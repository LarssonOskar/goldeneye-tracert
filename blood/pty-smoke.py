#!/usr/bin/env python3
"""PTY smoke test for the interactive Blood TUI.

Usage: python3 pty-smoke.py
Requires a release build at .build/goldeneye and macOS/Linux POSIX ptys.
"""
import fcntl
import os
import pty
import select
import shutil
import signal
import struct
import sys
import tempfile
import termios
import time

HERE = os.path.dirname(os.path.abspath(__file__))
BIN = os.environ.get("BLOOD_BIN", os.path.join(HERE, ".build", "goldeneye"))
FAKE_TRACEROUTE = os.path.join(HERE, "testdata", "fake-traceroute.sh")
COLS, ROWS = 132, 44


def spawn(args, extra_env=None):
    pid, fd = pty.fork()
    if pid == 0:
        env = os.environ.copy()
        env["TERM"] = "xterm-256color"
        env.pop("NO_COLOR", None)
        env.pop("FORCE_COLOR", None)
        if extra_env:
            env.update(extra_env)
        os.execvpe(BIN, [BIN] + args, env)
    fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack("HHHH", ROWS, COLS, 0, 0))
    return pid, fd


def drain(fd, secs):
    out = b""
    end = time.time() + secs
    while time.time() < end:
        r, _, _ = select.select([fd], [], [], 0.02)
        if not r:
            continue
        try:
            chunk = os.read(fd, 65536)
        except OSError:
            break
        if not chunk:
            break
        out += chunk
    return out


def complete_frame(fd, timeout=2.0):
    """Reads until a frame bounded by ESC[H markers is complete."""
    data = b""
    end = time.time() + timeout
    while time.time() < end:
        r, _, _ = select.select([fd], [], [], 0.02)
        if r:
            try:
                data += os.read(fd, 65536)
            except OSError:
                break
        parts = data.split(b"\x1b[H")
        if len(parts) >= 3 and parts[-2].strip():
            return parts[-2].decode("utf-8", "replace")
    parts = data.split(b"\x1b[H")
    if len(parts) >= 2:
        return parts[-2].decode("utf-8", "replace")
    return data.decode("utf-8", "replace")


def settle_and_frame(fd, flush=0.12):
    drain(fd, flush)
    return complete_frame(fd)


def last_frame(data):
    parts = data.split(b"\x1b[H")
    for part in reversed(parts):
        if b"GOLDENEYE TRACE v0.7.7" in part or b"BOOT SEQUENCE" in part:
            return part.decode("utf-8", "replace")
    return data.decode("utf-8", "replace")


def quit_and_wait(fd, pid, timeout=4):
    os.write(fd, b"q")
    out = b""
    end = time.time() + timeout
    while time.time() < end:
        r, _, _ = select.select([fd], [], [], 0.02)
        if r:
            try:
                out += os.read(fd, 65536)
            except OSError:
                pass
        done, status = os.waitpid(pid, os.WNOHANG)
        if done == pid:
            out += drain(fd, 0.1)
            return os.waitstatus_to_exitcode(status), out
    os.kill(pid, signal.SIGKILL)
    os.waitpid(pid, 0)
    return None, out


def wait_exit(fd, pid, timeout=4):
    out = b""
    end = time.time() + timeout
    while time.time() < end:
        r, _, _ = select.select([fd], [], [], 0.02)
        if r:
            try:
                out += os.read(fd, 65536)
            except OSError:
                pass
        done, status = os.waitpid(pid, os.WNOHANG)
        if done == pid:
            out += drain(fd, 0.1)
            return os.waitstatus_to_exitcode(status), out
    return None, out


def test_boot_pause_quit():
    pid, fd = spawn(["--demo", "--no-color"])
    boot = drain(fd, 0.35)
    assert b"BOOT SEQUENCE" in boot and b"GOLDENEYE" in boot, "boot frame"
    os.write(fd, b"x")
    frame = settle_and_frame(fd, 0.35)
    assert "ORBITAL TRACK" in frame and "SIGNAL ANALYSIS" in frame, "main frame after boot skip"
    assert "TARGET goldeneye.example" in frame
    os.write(fd, b" ")
    paused = settle_and_frame(fd, 0.25)
    assert "TRACE PAUSED" in paused, "paused status"
    os.write(fd, b" ")
    drain(fd, 0.2)
    code, tail = quit_and_wait(fd, pid)
    assert code == 0 and b"\x1b[?1049l" in tail, f"clean quit failed: {code}"
    os.close(fd)
    return "boot/frame/pause/quit"


def test_lock_spike_ping_dismiss():
    pid, fd = spawn(["--demo", "--no-color"])
    drain(fd, 0.15)
    os.write(fd, b"x")
    locked_out = drain(fd, 9.6)
    assert "TARGET LOCKED" in last_frame(locked_out), "demo never locked"
    os.write(fd, b"s")
    compose = settle_and_frame(fd, 0.25)
    assert "SPIKE READY" in compose and "SEND SPIKE" in compose, "compose overlay"
    os.write(fd, b"\r")
    sent_seen = False
    ping_seen = False
    deadline = time.time() + 5.0
    while time.time() < deadline and not (sent_seen and ping_seen):
        frame = complete_frame(fd, 0.5)
        if "PRESS ESC TO DISMISS" in frame:
            sent_seen = True
        if "NO ACK" in frame or ("ACK" in frame and "SPIKE SENT" in frame):
            ping_seen = True
            sent_seen = sent_seen or "PRESS ESC TO DISMISS" in frame
    assert sent_seen, "sent overlay text"
    assert ping_seen, "ping result (ACK/NO ACK)"
    os.write(fd, b"\x1b")
    dismissed = settle_and_frame(fd, 0.2)
    assert "PRESS ESC TO DISMISS" not in dismissed, "Esc did not dismiss overlay"
    code, _ = quit_and_wait(fd, pid)
    assert code == 0
    os.close(fd)
    return "lock/spike/ping/dismiss"


def test_prompt_and_real_trace():
    tmp = tempfile.mkdtemp(prefix="goldeneye-smoke-")
    try:
        target = os.path.join(tmp, "traceroute")
        shutil.copy(FAKE_TRACEROUTE, target)
        os.chmod(target, 0o755)
        env = {"PATH": tmp + os.pathsep + os.environ["PATH"]}
        pid, fd = spawn(["--demo", "--no-color", "--no-geo"], env)
        drain(fd, 0.15)
        os.write(fd, b"x")
        drain(fd, 0.3)
        os.write(fd, b"n")
        drain(fd, 0.15)
        os.write(fd, b"example.com")
        prompt = settle_and_frame(fd, 0.2)
        assert "NEW TARGET >" in prompt and "example.com" in prompt, "prompt line"
        os.write(fd, b"\x1b")
        cancelled = settle_and_frame(fd, 0.2)
        assert "NEW TARGET >" not in cancelled, "Esc cancel prompt"
        os.write(fd, b"n")
        settle_and_frame(fd, 0.1)
        os.write(fd, b"example.com\r")
        real = settle_and_frame(fd, 0.5)
        assert "example.com" in real and ("TARGET LOCKED" in real or "NO TARGET LOCK" in real), "real trace frame"
        code, _ = quit_and_wait(fd, pid)
        assert code == 0
        os.close(fd)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    return "prompt/cancel/real-trace"


def test_sigterm_restores_terminal():
    pid, fd = spawn(["--demo", "--no-color"])
    drain(fd, 0.25)
    os.write(fd, b"x")
    drain(fd, 0.2)
    os.kill(pid, signal.SIGTERM)
    code, tail = wait_exit(fd, pid)
    assert code == 0, f"SIGTERM exit {code}"
    assert b"\x1b[?25h" in tail and b"\x1b[?1049l" in tail, "terminal restore on SIGTERM"
    os.close(fd)
    return "SIGTERM restore"


def main():
    if not os.path.exists(BIN):
        print(f"missing binary {BIN}; build it first", file=sys.stderr)
        return 2
    tests = [test_boot_pause_quit, test_lock_spike_ping_dismiss, test_prompt_and_real_trace, test_sigterm_restores_terminal]
    failed = 0
    for test in tests:
        try:
            label = test()
            print(f"ok   {label}", flush=True)
        except AssertionError as error:
            failed += 1
            print(f"FAIL {test.__name__}: {error}", flush=True)
    print(f"pty-smoke: {len(tests) - failed}/{len(tests)} passed")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
