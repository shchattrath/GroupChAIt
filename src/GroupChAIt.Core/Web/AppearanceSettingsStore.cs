using System.Text.Json;
using System.Text.Json.Serialization;

namespace GroupChAIt.Core.Web;

public sealed record AppearanceSettings(string Mode, string Accent)
{
  public static AppearanceSettings Default { get; } = new("light", "#6366F1");

  public AppearanceSettings Validate()
  {
    if (Mode is not ("light" or "dark" or "system"))
    {
      throw new ArgumentException("Appearance mode must be light, dark, or system.");
    }

    if (Accent is null || Accent.Length != 7 || Accent[0] != '#' ||
        !Accent.AsSpan(1).ToArray().All(char.IsAsciiHexDigit))
    {
      throw new ArgumentException("Accent must be a six-digit hexadecimal color.");
    }

    return this with { Accent = Accent.ToUpperInvariant() };
  }
}

public sealed class AppearanceSettingsStore(string path) : IDisposable
{
  private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web)
  {
    UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow
  };
  private readonly SemaphoreSlim _gate = new(1, 1);
  private readonly string _path = Path.GetFullPath(path);

  public async Task<AppearanceSettings> ReadAsync(CancellationToken ct = default)
  {
    await _gate.WaitAsync(ct);
    try
    {
      string json;
      try
      {
        using var stream = File.OpenRead(_path);
        if (stream.Length > 1024)
        {
          throw new InvalidDataException("The appearance settings file is too large.");
        }

        using var reader = new StreamReader(stream);
        json = await reader.ReadToEndAsync(ct);
      }
      catch (Exception error) when (error is FileNotFoundException or DirectoryNotFoundException)
      {
        return AppearanceSettings.Default;
      }

      try
      {
        return (JsonSerializer.Deserialize<AppearanceSettings>(json, JsonOptions) ??
          throw new JsonException("Appearance settings cannot be null.")).Validate();
      }
      catch (Exception error) when (error is JsonException or ArgumentException)
      {
        throw new InvalidDataException("The appearance settings file is invalid.", error);
      }
    }
    finally
    {
      _gate.Release();
    }
  }

  public async Task<AppearanceSettings> WriteAsync(
    AppearanceSettings settings, CancellationToken ct = default)
  {
    settings = settings.Validate();
    await _gate.WaitAsync(ct);
    var temporary = _path + "." + Guid.NewGuid().ToString("N") + ".tmp";
    try
    {
      Directory.CreateDirectory(Path.GetDirectoryName(_path)!);
      await File.WriteAllTextAsync(temporary, JsonSerializer.Serialize(settings, JsonOptions), ct);
      File.Move(temporary, _path, overwrite: true);
      return settings;
    }
    finally
    {
      try
      {
        File.Delete(temporary);
      }
      catch (Exception error) when (error is IOException or UnauthorizedAccessException)
      {
        Console.Error.WriteLine(error);
      }

      _gate.Release();
    }
  }

  public void Dispose() => _gate.Dispose();
}
