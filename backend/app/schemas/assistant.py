from typing import Literal

from pydantic import BaseModel, Field

Language = Literal["en", "kn", "hi"]


class ChatTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(max_length=2000)


class ChatIn(BaseModel):
    message: str = Field(min_length=1, max_length=500)
    language: Language = "en"
    page: str = Field(default="/", max_length=200)
    history: list[ChatTurn] = Field(default=[], max_length=20)


class Action(BaseModel):
    label: str
    href: str


class ChatOut(BaseModel):
    reply: str
    actions: list[Action]
    suggest_ticket: bool
    refused: bool = False
    remaining_this_hour: int


class LLMChatReply(BaseModel):
    """What the LLM must return. Its actions are checked against real routes before use."""

    reply: str = ""
    actions: list[Action] = []
    unsure: bool = False
