// shortcut: web unlock is a confirm, not real auth; replace if web ships to users
const authenticate = async () => window.confirm('Unlock this note?');
const canLock = async () => true;

export { authenticate, canLock };
