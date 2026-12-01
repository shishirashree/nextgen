class ServiceError(Exception):
    """Expected domain failure; routers turn it into {"detail": ...} with this status."""

    def __init__(self, status_code: int, detail: str) -> None:
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail
