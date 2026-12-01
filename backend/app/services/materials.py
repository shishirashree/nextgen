"""The shared material catalogue. Materials are matched by name, ignoring case."""
from sqlalchemy import func, literal, or_, select
from sqlalchemy.orm import Session

from ..models import Material


def find_material(db: Session, name: str) -> Material | None:
    """A catalogue material whose name or one of its aliases equals `name`, ignoring case. Name matches win."""
    key = name.strip().lower()
    alias_hit = literal(key).in_(select(func.lower(func.unnest(Material.aliases))).correlate(Material).scalar_subquery())
    return db.scalar(
        select(Material)
        .where(or_(func.lower(Material.name) == key, alias_hit))
        .order_by(func.lower(Material.name) != key, Material.id)
        .limit(1)
    )


def get_or_create_material(db: Session, name: str, category: str, is_hazardous: bool) -> Material:
    """Suppliers may add a material; an existing catalogue entry is never changed."""
    material = db.scalar(select(Material).where(func.lower(Material.name) == name.lower()))
    if material is None:
        material = Material(name=name, category=category, is_hazardous=is_hazardous, aliases=[])
        db.add(material)
        db.flush()
    return material
