import re
from typing import Annotated, Any

from geoalchemy2 import WKBElement
from geoalchemy2.shape import from_shape, to_shape
from pydantic import AfterValidator, BaseModel, ConfigDict, Field
from pydantic_core import PydanticCustomError
from shapely.geometry import Point


class ORMModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class GeoPoint(BaseModel):
    """WGS84 point. Converted to/from PostGIS geography(Point,4326)."""

    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)

    def to_wkb(self) -> WKBElement:
        return from_shape(Point(self.lng, self.lat), srid=4326)

    @classmethod
    def from_db(cls, value: Any) -> "GeoPoint | None":
        if value is None:
            return None
        if isinstance(value, WKBElement):
            p = to_shape(value)
            return cls(lat=p.y, lng=p.x)
        return cls.model_validate(value)


_INDIAN_MOBILE = re.compile(r"^(?:\+?91|0)?([6-9]\d{9})$")


def normalise_phone(raw: str) -> str:
    """An Indian mobile number as +91XXXXXXXXXX. Spaces, dashes and brackets are ignored."""
    digits = re.sub(r"[\s\-()]", "", raw)
    m = _INDIAN_MOBILE.match(digits)
    if m is None:
        raise PydanticCustomError("phone", "Enter a 10-digit Indian mobile number, for example 98450 12345.")
    return f"+91{m.group(1)}"


Phone = Annotated[str, AfterValidator(normalise_phone)]
