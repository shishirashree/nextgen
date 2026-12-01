from typing import Any

from geoalchemy2 import WKBElement
from geoalchemy2.shape import from_shape, to_shape
from pydantic import BaseModel, ConfigDict, Field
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
