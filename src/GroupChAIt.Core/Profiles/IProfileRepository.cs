namespace GroupChAIt.Core.Profiles;

public interface IProfileRepository
{
  Task InitializeAsync(CancellationToken cancellationToken = default);

  Task<IReadOnlyList<AgentProfile>> ListAsync(
    CancellationToken cancellationToken = default);

  Task<CreateProfileResult> CreateAsync(
    ProfileInput input,
    CancellationToken cancellationToken = default);

  Task<AgentProfile?> UpdateAsync(
    string profileId,
    ProfileInput input,
    CancellationToken cancellationToken = default);

  Task<bool> DeleteAsync(
    string profileId,
    CancellationToken cancellationToken = default);

  Task<string?> RegenerateTokenAsync(
    string profileId,
    CancellationToken cancellationToken = default);

  Task<AgentProfile?> FindByTokenAsync(
    string rawToken,
    CancellationToken cancellationToken = default);
}
