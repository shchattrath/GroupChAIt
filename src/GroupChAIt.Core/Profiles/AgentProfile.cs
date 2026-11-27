namespace GroupChAIt.Core.Profiles;

public static class ProfileRoles
{
  public const string Lead = "lead";
  public const string Worker = "worker";
}

public sealed record AgentProfile(
  string Id,
  string DisplayName,
  string Accent,
  string PersonalityPrompt,
  DateTimeOffset PromptUpdatedAt,
  DateTimeOffset CreatedAt,
  string Role = ProfileRoles.Worker,
  string? TempPrompt = null,
  bool AllowAllActions = false)
{
  public string EffectivePrompt =>
    string.IsNullOrWhiteSpace(TempPrompt) ? PersonalityPrompt : TempPrompt;
}

public sealed record ProfileProposal(
  string Id,
  string Kind,
  string? TargetProfileId,
  string? TargetProfileName,
  string ProposedByProfileId,
  string ProposedByName,
  string ProposedName,
  string ProposedAccent,
  string ProposedDescription,
  string ProposedPrompt,
  string? CurrentPrompt,
  string Scope,
  string Reason,
  string Status,
  DateTimeOffset CreatedAt);

public sealed record CreateProfileResult(
  AgentProfile Profile,
  string RawToken);

public sealed record ProfileInput(
  string DisplayName,
  string Accent,
  string PersonalityPrompt,
  bool AllowAllActions = false);
