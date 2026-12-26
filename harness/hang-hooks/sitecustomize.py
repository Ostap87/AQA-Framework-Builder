# W5: Python imports this module at start when its folder is on PYTHONPATH (harness/hang-evidence.mjs). Shortly before the
# time limit of the harness command, a background thread writes the stack of every Python thread to a file. A program that
# ends earlier is not affected.
# Not `faulthandler.dump_traceback_later`: its timer reads the stacks without the interpreter lock, which crashed busy
# Python 3.12 and 3.13 processes on Windows (access violation), and pytest cancels it after a failed test. This thread holds
# the lock while it writes. It gets the lock while the main thread waits for a lock, a socket or a process, but not while a
# native call keeps it.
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
    import _thread
    import faulthandler

    # A plain descriptor: an unclosed file object would be a ResourceWarning in the tests. The empty file also tells the
    # harness that the process has the hook.
    file = os.open(os.path.join(folder, f"python-{os.getpid()}.txt"), os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)

    def dump(sleep=time.sleep, write=faulthandler.dump_traceback):
        try:
            sleep(wait)
            write(file=file, all_threads=True)
        except BaseException:
            # Evidence only: it must never change a run.
            pass

    # `_thread` and not `threading`: the thread keeps no program alive and is not among the threads a test sees.
    _thread.start_new_thread(dump, ())


try:
    _arm()
except Exception:
    # As above.
    pass
del _arm
