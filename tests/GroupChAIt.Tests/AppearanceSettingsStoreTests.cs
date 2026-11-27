using GroupChAIt.Core.Web;

namespace GroupChAIt.Tests;

public sealed class AppearanceSettingsStoreTests
{
  [Fact]
  public async Task DefaultsAndSettingsSurviveAStoreRestart()
  {
    var path = Path.Combine(Path.GetTempPath(), "groupchait-appearance-" + Guid.NewGuid() + ".json");
    try
    {
      using (var store = new AppearanceSettingsStore(path))
      {
        Assert.Equal(AppearanceSettings.Default, await store.ReadAsync());
        Assert.Equal(new("system", "#12ABCD"),
          await store.WriteAsync(new("system", "#12abcd")));
      }

      using var reopened = new AppearanceSettingsStore(path);
      Assert.Equal(new("system", "#12ABCD"), await reopened.ReadAsync());
      await Assert.ThrowsAsync<ArgumentException>(() =>
        reopened.WriteAsync(new("invalid", "#FFFFFF")));
      await Assert.ThrowsAsync<ArgumentException>(() =>
        reopened.WriteAsync(new("dark", "red")));
      Assert.Equal(new("system", "#12ABCD"), await reopened.ReadAsync());
      await reopened.WriteAsync(AppearanceSettings.Default);
      Assert.Equal(AppearanceSettings.Default, await reopened.ReadAsync());
    }
    finally
    {
      File.Delete(path);
    }
  }

  [Theory]
  [InlineData("{")]
  [InlineData("null")]
  [InlineData("{\"mode\":\"dark\"}")]
  [InlineData("{\"mode\":\"other\",\"accent\":\"#FFFFFF\"}")]
  [InlineData("{\"mode\":\"dark\",\"accent\":\"#FFFFFF\",\"extra\":true}")]
  public async Task CorruptSettingsAreReportedWithoutOverwriting(string json)
  {
    var path = Path.Combine(Path.GetTempPath(), "groupchait-appearance-" + Guid.NewGuid() + ".json");
    try
    {
      await File.WriteAllTextAsync(path, json);
      using var store = new AppearanceSettingsStore(path);
      await Assert.ThrowsAsync<InvalidDataException>(() => store.ReadAsync());
      Assert.Equal(json, await File.ReadAllTextAsync(path));
    }
    finally
    {
      File.Delete(path);
    }
  }

  [Fact]
  public async Task FailedWriteDoesNotClaimSuccess()
  {
    var path = Path.Combine(Path.GetTempPath(), "groupchait-appearance-" + Guid.NewGuid());
    Directory.CreateDirectory(path);
    try
    {
      using var store = new AppearanceSettingsStore(path);
      var error = await Record.ExceptionAsync(() =>
        store.WriteAsync(new("dark", "#123456")));
      Assert.True(error is IOException or UnauthorizedAccessException);
      Assert.Empty(Directory.GetFiles(path));
    }
    finally
    {
      Directory.Delete(path);
    }
  }
}
