using System.Globalization;
using System.Text.RegularExpressions;
using Microsoft.Data.Sqlite;

namespace GroupChAIt.Core.Profiles;

public sealed partial class SqliteProfileRepository(string databasePath)
  : IProfileRepository
{
  private const int CurrentSchemaVersion = 1;
  private readonly string _connectionString =
    new SqliteConnectionStringBuilder
    {
      DataSource = databasePath,
      Mode = SqliteOpenMode.ReadWriteCreate,
      Cache = SqliteCacheMode.Shared,
      Pooling = false
    }.ToString();

  public async Task InitializeAsync(
    CancellationToken cancellationToken = default)
  {
    var directory = Path.GetDirectoryName(databasePath);
    if (!string.IsNullOrWhiteSpace(directory))
    {
      Directory.CreateDirectory(directory);
    }

    await using var connection = await OpenAsync(cancellationToken);
    await ExecuteAsync(
      connection,
      null,
      "PRAGMA journal_mode = WAL;",
      cancellationToken);
    await using var transaction =
      (SqliteTransaction)await connection.BeginTransactionAsync(cancellationToken);
    await ExecuteAsync(
      connection,
      transaction,
      "CREATE TABLE IF NOT EXISTS schema_version (" +
      "version INTEGER NOT NULL, applied_at TEXT NOT NULL);",
      cancellationToken);
    await ExecuteAsync(
      connection,
      transaction,
      """
      CREATE TABLE IF NOT EXISTS profiles (
        id TEXT PRIMARY KEY,
        display_name TEXT NOT NULL,
        accent TEXT NOT NULL,
        personality_prompt TEXT NOT NULL,
        prompt_updated_at TEXT NOT NULL,
        token_hash TEXT NULL,
        created_at TEXT NOT NULL,
        deleted_at TEXT NULL
      );
      """,
      cancellationToken);
    await ExecuteAsync(
      connection,
      transaction,
      """
      CREATE UNIQUE INDEX IF NOT EXISTS ux_profiles_active_name
      ON profiles(display_name COLLATE NOCASE)
      WHERE deleted_at IS NULL;
      """,
      cancellationToken);
    await ExecuteAsync(
      connection,
      transaction,
      """
      INSERT INTO schema_version(version, applied_at)
      SELECT $version, $appliedAt
      WHERE NOT EXISTS (
        SELECT 1 FROM schema_version WHERE version = $version
      );
      """,
      cancellationToken,
      ("$version", CurrentSchemaVersion),
      ("$appliedAt", Format(DateTimeOffset.UtcNow)));

    await transaction.CommitAsync(cancellationToken);
  }

  public async Task<IReadOnlyList<AgentProfile>> ListAsync(
    CancellationToken cancellationToken = default)
  {
    await using var connection = await OpenAsync(cancellationToken);
    await using var command = connection.CreateCommand();
    command.CommandText =
      """
      SELECT id, display_name, accent, personality_prompt,
             prompt_updated_at, created_at
      FROM profiles
      WHERE deleted_at IS NULL
      ORDER BY display_name COLLATE NOCASE;
      """;

    var profiles = new List<AgentProfile>();
    await using var reader = await command.ExecuteReaderAsync(cancellationToken);
    while (await reader.ReadAsync(cancellationToken))
    {
      profiles.Add(ReadProfile(reader));
    }

    return profiles;
  }

  public async Task<CreateProfileResult> CreateAsync(
    ProfileInput input,
    CancellationToken cancellationToken = default)
  {
    var normalized = Validate(input);
    var now = DateTimeOffset.UtcNow;
    var rawToken = ProfileToken.Generate();
    var profile = new AgentProfile(
      Guid.NewGuid().ToString("N"),
      normalized.DisplayName,
      normalized.Accent,
      normalized.PersonalityPrompt,
      now,
      now);

    await using var connection = await OpenAsync(cancellationToken);
    await using var command = connection.CreateCommand();
    command.CommandText =
      """
      INSERT INTO profiles (
        id, display_name, accent, personality_prompt,
        prompt_updated_at, token_hash, created_at, deleted_at
      )
      VALUES (
        $id, $displayName, $accent, $prompt,
        $promptUpdatedAt, $tokenHash, $createdAt, NULL
      );
      """;
    Add(command, "$id", profile.Id);
    Add(command, "$displayName", profile.DisplayName);
    Add(command, "$accent", profile.Accent);
    Add(command, "$prompt", profile.PersonalityPrompt);
    Add(command, "$promptUpdatedAt", Format(profile.PromptUpdatedAt));
    Add(command, "$tokenHash", ProfileToken.Hash(rawToken));
    Add(command, "$createdAt", Format(profile.CreatedAt));

    try
    {
      await command.ExecuteNonQueryAsync(cancellationToken);
    }
    catch (SqliteException error)
      when (error.SqliteExtendedErrorCode == 2067)
    {
      throw new ProfileConflictException(profile.DisplayName);
    }

    return new CreateProfileResult(profile, rawToken);
  }

  public async Task<AgentProfile?> UpdateAsync(
    string profileId,
    ProfileInput input,
    CancellationToken cancellationToken = default)
  {
    var normalized = Validate(input);
    var updatedAt = DateTimeOffset.UtcNow;

    await using var connection = await OpenAsync(cancellationToken);
    await using var command = connection.CreateCommand();
    command.CommandText =
      """
      UPDATE profiles
      SET display_name = $displayName,
          accent = $accent,
          personality_prompt = $prompt,
          prompt_updated_at = $promptUpdatedAt
      WHERE id = $id AND deleted_at IS NULL;
      """;
    Add(command, "$id", profileId);
    Add(command, "$displayName", normalized.DisplayName);
    Add(command, "$accent", normalized.Accent);
    Add(command, "$prompt", normalized.PersonalityPrompt);
    Add(command, "$promptUpdatedAt", Format(updatedAt));

    try
    {
      var affected = await command.ExecuteNonQueryAsync(cancellationToken);
      return affected == 0
        ? null
        : await ReadAsync(connection, profileId, cancellationToken);
    }
    catch (SqliteException error)
      when (error.SqliteExtendedErrorCode == 2067)
    {
      throw new ProfileConflictException(normalized.DisplayName);
    }
  }

  public async Task<bool> DeleteAsync(
    string profileId,
    CancellationToken cancellationToken = default)
  {
    await using var connection = await OpenAsync(cancellationToken);
    await using var command = connection.CreateCommand();
    command.CommandText =
      """
      UPDATE profiles
      SET deleted_at = $deletedAt,
          token_hash = NULL
      WHERE id = $id AND deleted_at IS NULL;
      """;
    Add(command, "$id", profileId);
    Add(command, "$deletedAt", Format(DateTimeOffset.UtcNow));
    return await command.ExecuteNonQueryAsync(cancellationToken) == 1;
  }

  public async Task<string?> RegenerateTokenAsync(
    string profileId,
    CancellationToken cancellationToken = default)
  {
    var rawToken = ProfileToken.Generate();

    await using var connection = await OpenAsync(cancellationToken);
    await using var command = connection.CreateCommand();
    command.CommandText =
      """
      UPDATE profiles
      SET token_hash = $tokenHash
      WHERE id = $id AND deleted_at IS NULL;
      """;
    Add(command, "$id", profileId);
    Add(command, "$tokenHash", ProfileToken.Hash(rawToken));

    return await command.ExecuteNonQueryAsync(cancellationToken) == 1
      ? rawToken
      : null;
  }

  public async Task<AgentProfile?> FindByTokenAsync(
    string rawToken,
    CancellationToken cancellationToken = default)
  {
    var tokenHash = ProfileToken.Hash(rawToken);

    await using var connection = await OpenAsync(cancellationToken);
    await using var command = connection.CreateCommand();
    command.CommandText =
      """
      SELECT id, display_name, accent, personality_prompt,
             prompt_updated_at, created_at
      FROM profiles
      WHERE token_hash = $tokenHash AND deleted_at IS NULL
      LIMIT 1;
      """;
    Add(command, "$tokenHash", tokenHash);

    await using var reader = await command.ExecuteReaderAsync(cancellationToken);
    return await reader.ReadAsync(cancellationToken)
      ? ReadProfile(reader)
      : null;
  }

  private static ProfileInput Validate(ProfileInput input)
  {
    var displayName = input.DisplayName.Trim();
    var accent = input.Accent.Trim().ToUpperInvariant();
    var prompt = input.PersonalityPrompt.Trim();

    if (displayName.Length is < 1 or > 80)
    {
      throw new ProfileValidationException(
        "Profile name must contain between 1 and 80 characters.");
    }

    if (!NamePattern().IsMatch(displayName))
    {
      throw new ProfileValidationException(
        "Profile name cannot contain spaces; use letters, numbers, '-' or '_'.");
    }

    if (string.Equals(displayName, "everyone", StringComparison.OrdinalIgnoreCase))
    {
      throw new ProfileValidationException(
        "Profile name 'everyone' is reserved for @everyone mentions.");
    }

    if (!AccentPattern().IsMatch(accent))
    {
      throw new ProfileValidationException(
        "Accent must be a six-digit hexadecimal color, for example #29C7D8.");
    }

    if (prompt.Length is < 1 or > 16 * 1024)
    {
      throw new ProfileValidationException(
        "Personality prompt must contain between 1 and 16384 characters.");
    }

    return new ProfileInput(displayName, accent, prompt);
  }

  private static AgentProfile ReadProfile(SqliteDataReader reader)
  {
    return new AgentProfile(
      reader.GetString(0),
      reader.GetString(1),
      reader.GetString(2),
      reader.GetString(3),
      DateTimeOffset.Parse(reader.GetString(4), CultureInfo.InvariantCulture),
      DateTimeOffset.Parse(reader.GetString(5), CultureInfo.InvariantCulture));
  }

  private static async Task<AgentProfile?> ReadAsync(
    SqliteConnection connection,
    string profileId,
    CancellationToken cancellationToken)
  {
    await using var command = connection.CreateCommand();
    command.CommandText =
      """
      SELECT id, display_name, accent, personality_prompt,
             prompt_updated_at, created_at
      FROM profiles
      WHERE id = $id AND deleted_at IS NULL;
      """;
    Add(command, "$id", profileId);

    await using var reader = await command.ExecuteReaderAsync(cancellationToken);
    return await reader.ReadAsync(cancellationToken)
      ? ReadProfile(reader)
      : null;
  }

  private async Task<SqliteConnection> OpenAsync(
    CancellationToken cancellationToken)
  {
    var connection = new SqliteConnection(_connectionString);
    await connection.OpenAsync(cancellationToken);
    await ExecuteAsync(
      connection,
      null,
      "PRAGMA busy_timeout = 5000;",
      cancellationToken);
    return connection;
  }

  private static async Task ExecuteAsync(
    SqliteConnection connection,
    SqliteTransaction? transaction,
    string sql,
    CancellationToken cancellationToken,
    params (string Name, object? Value)[] parameters)
  {
    await using var command = connection.CreateCommand();
    command.Transaction = transaction;
    command.CommandText = sql;

    foreach (var (name, value) in parameters)
    {
      Add(command, name, value);
    }

    await command.ExecuteNonQueryAsync(cancellationToken);
  }

  private static void Add(
    SqliteCommand command,
    string name,
    object? value)
  {
    command.Parameters.AddWithValue(name, value ?? DBNull.Value);
  }

  private static string Format(DateTimeOffset value)
  {
    return value.ToUniversalTime().ToString("O", CultureInfo.InvariantCulture);
  }

  [GeneratedRegex("^#[0-9A-F]{6}$", RegexOptions.CultureInvariant)]
  private static partial Regex AccentPattern();

  [GeneratedRegex("^[A-Za-z0-9_-]{1,80}$", RegexOptions.CultureInvariant)]
  private static partial Regex NamePattern();
}
