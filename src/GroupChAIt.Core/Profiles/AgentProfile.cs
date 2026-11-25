namespace GroupChAIt.Core.Profiles;

public sealed record AgentProfile(
  string Id,
  string DisplayName,
  string Accent,
  string PersonalityPrompt,
  DateTimeOffset PromptUpdatedAt,
  DateTimeOffset CreatedAt);

public sealed record CreateProfileResult(
  AgentProfile Profile,
  string RawToken);

public sealed record ProfileInput(
  string DisplayName,
  string Accent,
  string PersonalityPrompt);
