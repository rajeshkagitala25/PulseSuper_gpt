"""Store the user's read-only Upstox credential in macOS Keychain."""
import getpass
import os
import sys
import warnings

SERVICE = 'PulseSuper.Upstox'
ACCOUNT = 'analytics'


def vault():
    if sys.platform != 'darwin':
        raise SystemExit('Keychain setup requires macOS. Use UPSTOX_ANALYTICS_TOKEN on Linux.')
    from keyring.backends.macOS import Keyring
    return Keyring()


def prompt():
    if not sys.stdin.isatty():
        raise SystemExit('No interactive terminal. Run bash start.sh --setup first.')
    with warnings.catch_warnings():
        warnings.simplefilter('error', getpass.GetPassWarning)
        value = getpass.getpass('Upstox Analytics Token (hidden): ').strip()
    if not value or any(c.isspace() for c in value):
        raise SystemExit('Invalid token input.')
    return value


def retrieve(scheduled=False):
    value = os.getenv('UPSTOX_ANALYTICS_TOKEN')
    if not value and sys.platform == 'darwin':
        value = vault().get_password(SERVICE, ACCOUNT)
    if not value and scheduled:
        raise SystemExit('No Analytics Token saved. Run bash start.sh --setup.')
    return value or os.getenv('UPSTOX_ACCESS_TOKEN') or prompt()


def setup(validate):
    store = vault()
    token = prompt()
    validate(token)
    store.set_password(SERVICE, ACCOUNT, token)
    print('Upstox authorised the feed. Credential saved in macOS Keychain.')


def forget():
    store = vault()
    if store.get_password(SERVICE, ACCOUNT):
        store.delete_password(SERVICE, ACCOUNT)
    print('Saved credential removed. Stop any running sessions separately.')
