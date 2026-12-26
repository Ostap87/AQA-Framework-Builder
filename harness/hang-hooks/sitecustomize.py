# W5: Python imports this module at start when its folder is on PYTHONPATH (harness/hang-evidence.mjs). Shortly before the
# time limit of the harness command, a C thread of faulthandler writes the stack of every Python thread to a file. It
# needs no GIL, so it also works while the main thread is blocked. A program that ends earlier is not affected.
def _arm():
    import os

    folder = os.environ.get("HARNESS_STACKS_DIR")
    at = os.environ.get("HARNESS_STACKS_AT")
    if not folder or not at:
        return
    import time

    wait = float(at) / 1000 - time.time()
    if wait <= 0:
        return
    import faulthandler

    # A plain descriptor: an unclosed file object would be a ResourceWarning in the tests.
    file = os.open(os.path.join(folder, f"python-{os.getpid()}.txt"), os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    faulthandler.dump_traceback_later(wait, file=file)


try:
    _arm()
except Exception:
    # Evidence only: it must never change a run.
    pass
del _arm
