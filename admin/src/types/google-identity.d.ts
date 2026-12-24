// Types for the small part of Google Identity Services (GIS) the web sign-in
// uses. GIS is a script loaded at runtime from accounts.google.com, so there
// is no npm package to import types from; these follow Google's reference:
// https://developers.google.com/identity/gsi/web/reference/js-reference

export {};   // makes this file a module, so `declare global` below is allowed

declare global {
    // What GIS hands the callback after the admin picks an account
    interface GoogleCredentialResponse {
        credential?: string;   // the ID token (a JWT) our backend verifies
        select_by?: string;    // how the account was chosen; not used
    }

    interface GoogleIdConfiguration {
        client_id: string;
        callback: (response: GoogleCredentialResponse) => void;
        auto_select?: boolean;
        cancel_on_tap_outside?: boolean;
        ux_mode?: "popup" | "redirect";
        context?: "signin" | "signup" | "use";
    }

    interface GoogleButtonConfiguration {
        type?: "standard" | "icon";
        theme?: "outline" | "filled_blue" | "filled_black";
        size?: "large" | "medium" | "small";
        text?: "signin_with" | "signup_with" | "continue_with" | "signin";
        shape?: "rectangular" | "pill" | "circle" | "square";
        logo_alignment?: "left" | "center";
        width?: number;        // in pixels, up to 400
        locale?: string;
    }

    interface GoogleAccountsId {
        initialize(config: GoogleIdConfiguration): void;
        renderButton(parent: HTMLElement, options: GoogleButtonConfiguration): void;
        disableAutoSelect(): void;
    }

    interface Window {
        google?: { accounts?: { id?: GoogleAccountsId } };
    }
}
