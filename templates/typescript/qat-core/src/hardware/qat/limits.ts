/**
 * The verdict of a measurement or of a whole test record. MARGINAL is a pass that lies inside the marginal band next to a
 * limit: the unit ships, but the record shows that it was close.
 */
export type Outcome = 'PASS' | 'MARGINAL' | 'FAIL';

const SEVERITY: Record<Outcome, number> = { PASS: 0, MARGINAL: 1, FAIL: 2 };

/** The worse of two outcomes: FAIL over MARGINAL over PASS. */
export function worst(a: Outcome, b: Outcome): Outcome {
  return SEVERITY[b] > SEVERITY[a] ? b : a;
}

/** True for PASS and MARGINAL. */
export function passed(outcome: Outcome): boolean {
  return outcome !== 'FAIL';
}

/**
 * The acceptance limits of a numeric measurement: `low <= value <= high` passes, anything else fails. A value within
 * `marginal` of either limit (still inside) is MARGINAL. Use `-Infinity` or `Infinity` for a one-sided limit.
 *
 * ```ts
 * const supply = Limits.between(11.4, 12.6, 'V').withMarginal(0.1);
 * supply.evaluate(12.0); // 'PASS'
 * supply.evaluate(12.55); // 'MARGINAL'
 * supply.evaluate(12.7); // 'FAIL'
 * ```
 */
export class Limits {
  private constructor(
    readonly low: number,
    readonly high: number,
    readonly unit: string,
    readonly marginal: number,
  ) {
    if (Number.isNaN(low) || Number.isNaN(high) || low > high) {
      throw new RangeError(`Invalid limits: low ${low} must not be greater than high ${high}`);
    }
    if (Number.isNaN(marginal) || marginal < 0) {
      throw new RangeError(`The marginal band must be zero or positive, got ${marginal}`);
    }
  }

  /** Limits from `low` to `high` (both inclusive) without a marginal band. */
  static between(low: number, high: number, unit = ''): Limits {
    return new Limits(low, high, unit, 0);
  }

  /** `value` exactly, give or take `tolerance`. */
  static around(value: number, tolerance: number, unit = ''): Limits {
    return Limits.between(value - tolerance, value + tolerance, unit);
  }

  /** The same limits with a marginal band of `band` inside each limit. */
  withMarginal(band: number): Limits {
    return new Limits(this.low, this.high, this.unit, band);
  }

  /** Evaluates a measured value against these limits. NaN always fails. */
  evaluate(value: number): Outcome {
    if (Number.isNaN(value) || value < this.low || value > this.high) return 'FAIL';
    if (value - this.low < this.marginal || this.high - value < this.marginal) return 'MARGINAL';
    return 'PASS';
  }

  /** The limits as text, for example `[11.4 .. 12.6] V`. */
  describe(): string {
    return `[${this.low} .. ${this.high}]${this.unit === '' ? '' : ` ${this.unit}`}`;
  }
}
