// What both GoogleSignInButton.native.tsx and GoogleSignInButton.web.tsx accept,
// so the shared Sign in screen can use either without knowing which it got.
export interface GoogleSignInButtonProps {
    onIdToken: (idToken: string) => void;   // Google confirmed an account: send this to our backend
    onError: (message: string) => void;     // Google's side failed: a sentence to show
    disabled: boolean;                      // true while our backend is checking the token
}
