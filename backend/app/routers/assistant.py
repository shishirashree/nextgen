from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import require_role
from ..models import User
from ..schemas.assistant import ChatIn, ChatOut
from ..services import assistant
from ..services.errors import ServiceError

router = APIRouter(prefix="/assistant", tags=["assistant"])


@router.post("/chat", response_model=ChatOut)
def chat(data: ChatIn, user: User = Depends(require_role("supplier", "buyer")), db: Session = Depends(get_db)) -> ChatOut:
    """Ask SymbioGuide. It only explains and links to pages; it never acts for you."""
    try:
        return assistant.chat(db, user, data)
    except ServiceError as e:
        raise HTTPException(e.status_code, e.detail)
