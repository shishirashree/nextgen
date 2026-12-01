"""Open chat sockets per enquiry, in memory (one backend process). Sends new deal-room messages to both parties live."""
import logging
from collections import defaultdict
from typing import Any

import anyio
from anyio.from_thread import run as run_from_thread
from fastapi import WebSocket

log = logging.getLogger(__name__)


class Hub:
    def __init__(self) -> None:
        self._rooms: dict[int, set[WebSocket]] = defaultdict(set)

    def join(self, enquiry_id: int, socket: WebSocket) -> None:
        self._rooms[enquiry_id].add(socket)

    def leave(self, enquiry_id: int, socket: WebSocket) -> None:
        room = self._rooms.get(enquiry_id)
        if room is not None:
            room.discard(socket)
            if not room:
                del self._rooms[enquiry_id]

    async def broadcast(self, enquiry_id: int, payload: dict[str, Any]) -> None:
        for socket in list(self._rooms.get(enquiry_id, ())):
            try:
                await socket.send_json(payload)
            except (RuntimeError, OSError) as e:  # socket closed under us
                log.info("Dropping closed chat socket: %s", e)
                self.leave(enquiry_id, socket)

    def broadcast_from_thread(self, enquiry_id: int, payload: dict[str, Any]) -> None:
        """For sync (threadpool) endpoints. A message that can't be pushed live still loads from history."""
        if not self._rooms.get(enquiry_id):
            return
        try:
            run_from_thread(self.broadcast, enquiry_id, payload)
        except (RuntimeError, anyio.NoEventLoopError) as e:
            log.warning("Could not push chat message live: %s", e)


hub = Hub()
