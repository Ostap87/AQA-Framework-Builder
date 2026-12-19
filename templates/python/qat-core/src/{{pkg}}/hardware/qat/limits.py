"""Acceptance limits of a numeric measurement and the verdict they give."""

import math
from dataclasses import dataclass, replace
from enum import StrEnum
from typing import Self


class Outcome(StrEnum):
    """The verdict of a measurement or of a whole test record.

    MARGINAL is a pass inside the marginal band next to a limit: the unit ships, but the record shows it was close.
    """

    PASS = "PASS"
    MARGINAL = "MARGINAL"
    FAIL = "FAIL"

    @property
    def passed(self) -> bool:
        """True for PASS and MARGINAL."""
        return self is not Outcome.FAIL


_SEVERITY = {Outcome.PASS: 0, Outcome.MARGINAL: 1, Outcome.FAIL: 2}


def worst(a: Outcome, b: Outcome) -> Outcome:
    """The worse of two outcomes: FAIL over MARGINAL over PASS."""
    return b if _SEVERITY[b] > _SEVERITY[a] else a


def number(value: float) -> str:
    """A limit or a value as text: `11.4`, `12`, `-inf`."""
    return f"{value:g}"


@dataclass(frozen=True)
class Limits:
    """The acceptance limits of a numeric measurement: `low <= value <= high` passes, anything else fails.

    A value within `marginal` of either limit (still inside) is MARGINAL. Use `-math.inf` or `math.inf` for a
    one-sided limit::

        supply = Limits.between(11.4, 12.6, "V").with_marginal(0.1)
        supply.evaluate(12.0)  # Outcome.PASS
        supply.evaluate(12.55)  # Outcome.MARGINAL
        supply.evaluate(12.7)  # Outcome.FAIL
    """

    low: float
    high: float
    unit: str = ""
    marginal: float = 0.0

    def __post_init__(self) -> None:
        if math.isnan(self.low) or math.isnan(self.high) or self.low > self.high:
            raise ValueError(f"Invalid limits: low {self.low} must not be greater than high {self.high}")
        if math.isnan(self.marginal) or self.marginal < 0:
            raise ValueError(f"The marginal band must be zero or positive, got {self.marginal}")

    @classmethod
    def between(cls, low: float, high: float, unit: str = "") -> Self:
        """Limits from `low` to `high` (both inclusive) without a marginal band."""
        return cls(low, high, unit)

    @classmethod
    def around(cls, value: float, tolerance: float, unit: str = "") -> Self:
        """`value` exactly, give or take `tolerance`."""
        return cls(value - tolerance, value + tolerance, unit)

    def with_marginal(self, band: float) -> Self:
        """The same limits with a marginal band of `band` inside each limit."""
        return replace(self, marginal=band)

    def evaluate(self, value: float) -> Outcome:
        """Judges a measured value against these limits. NaN always fails."""
        if math.isnan(value) or value < self.low or value > self.high:
            return Outcome.FAIL
        if value - self.low < self.marginal or self.high - value < self.marginal:
            return Outcome.MARGINAL
        return Outcome.PASS

    def describe(self) -> str:
        """The limits as text, for example `[11.4 .. 12.6] V`."""
        unit = f" {self.unit}" if self.unit else ""
        return f"[{number(self.low)} .. {number(self.high)}]{unit}"
