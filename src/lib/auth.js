import * as LocalAuthentication from 'expo-local-authentication';

// Resolves true only when the user passed Face ID / Touch ID or the device passcode.
const authenticate = () => LocalAuthentication.authenticateAsync({ promptMessage: 'Unlock note', fallbackLabel: 'Use passcode', disableDeviceFallback: false }).then(r => r.success, () => false);
// NONE: no biometrics enrolled and no passcode, so a lock could never be opened.
const canLock = () => LocalAuthentication.getEnrolledLevelAsync().then(level => level !== LocalAuthentication.SecurityLevel.NONE, () => false);

export { authenticate, canLock };
