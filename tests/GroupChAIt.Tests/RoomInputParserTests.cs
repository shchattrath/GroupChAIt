using GroupChAIt.Core.Rooms;

namespace GroupChAIt.Tests;

public sealed class RoomInputParserTests
{
  [Fact]
  public void Plain_text_extracts_unique_mentions_and_ignores_emails()
  {
    var parsed = Assert.IsType<ParsedMessage>(
      RoomInputParser.Parse(
        "Hey @Commedian and @comedic-relief (cc @commedian, test@example.com)!"));

    Assert.False(parsed.MentionsEveryone);
    Assert.Equal(["Commedian", "comedic-relief"], parsed.MentionedHandles);
  }

  [Fact]
  public void Everyone_mention_is_tracked_separately_from_handles()
  {
    var parsed = Assert.IsType<ParsedMessage>(
      RoomInputParser.Parse("@everyone please check @Architect's diff"));

    Assert.True(parsed.MentionsEveryone);
    Assert.Equal(["Architect"], parsed.MentionedHandles);
  }

  [Fact]
  public void SetStatus_enforces_ready_or_busy_enum()
  {
    var busy = Assert.IsType<ParsedSetStatusCommand>(
      RoomInputParser.Parse("/setStatus busy refactoring parser"));
    Assert.Equal(AgentAvailability.Busy, busy.Availability);
    Assert.Equal("refactoring parser", busy.Note);

    var ready = Assert.IsType<ParsedSetStatusCommand>(
      RoomInputParser.Parse("/setStatus READY"));
    Assert.Equal(AgentAvailability.Ready, ready.Availability);
    Assert.Null(ready.Note);

    Assert.IsType<ParsedInvalidCommand>(
      RoomInputParser.Parse("/setStatus away"));
  }

  [Fact]
  public void Read_and_ack_and_join_parse_arguments()
  {
    var join = Assert.IsType<ParsedJoinCommand>(
      RoomInputParser.Parse("/join busy starting build"));
    Assert.Equal(AgentAvailability.Busy, join.Availability);
    Assert.Equal("starting build", join.Note);

    var read = Assert.IsType<ParsedReadCommand>(
      RoomInputParser.Parse("/read 42 15"));
    Assert.Equal(42L, read.AfterCursor);
    Assert.Equal(15, read.WaitSeconds);

    var ack = Assert.IsType<ParsedAckCommand>(
      RoomInputParser.Parse("/ack evt-123 done"));
    Assert.Equal("evt-123", ack.EventId);
    Assert.Equal("done", ack.Note);
  }

  [Fact]
  public void Unknown_slash_commands_are_reported_distinctly()
  {
    var unknown = Assert.IsType<ParsedUnknownCommand>(
      RoomInputParser.Parse("/dance now"));

    Assert.Equal("dance", unknown.CommandName);
  }
}
