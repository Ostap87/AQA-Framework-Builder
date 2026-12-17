"""Waiting for something to happen, with tenacity (the role Awaitility plays for Java)."""

from collections.abc import Callable

from tenacity import RetryError, Retrying, retry_if_result, stop_after_delay, wait_fixed


def wait_until[T](probe: Callable[[], T | None], *, timeout: float = 10.0, interval: float = 0.2) -> T:
    """Calls `probe` until it returns a value other than None or False and returns that value.

    An exception from `probe` fails at once; a probe that never succeeds raises TimeoutError after `timeout` seconds.
    """
    retrying = Retrying(
        retry=retry_if_result(lambda value: value is None or value is False),
        stop=stop_after_delay(timeout),
        wait=wait_fixed(interval),
    )
    try:
        result = retrying(probe)
    except RetryError as error:
        raise TimeoutError(f"The condition did not hold within {timeout} s.") from error
    assert result is not None
    return result
