from dataclasses import dataclass


@dataclass(frozen=True)
class Draft:
    """One chapter as found in a source. `number` is None if the source does not say."""

    number: int | None
    title: str = ""
    body: str = ""
    source_url: str = ""
    note: str = ""
