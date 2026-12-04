# Finish Google sign-in

The Google buttons and return page are ready. Google sign-in is not yet verified end to end: your Supabase project's Google provider must be enabled by you.

## 1. Google Cloud Console

Open the OAuth **Web application** client in Google Cloud Console → Google Auth Platform → Clients.

- Authorized JavaScript origin: `https://ezana.lovable.app`
- Authorized redirect URI: `https://cogjlddwevfujbzsnpfy.supabase.co/auth/v1/callback`

Copy the client ID and client secret from that OAuth client. Do not paste the secret in chat.

## 2. Supabase Google provider

Open https://supabase.com/dashboard/project/cogjlddwevfujbzsnpfy/auth/providers → Google.

Enable Google, enter that client's ID and secret, and save. Saving `GOOGLE_OAUTH_CLIENT_ID` in Lovable alone does not configure this external provider.

## 3. Supabase return addresses

Under Authentication → URL Configuration:

- Site URL: `https://ezana.lovable.app`
- Add Redirect URL: `https://ezana.lovable.app/auth/callback`
- Add Redirect URL: `https://id-preview--1d253571-adb0-4ce9-b388-98b917388306.lovable.app/auth/callback`

## 4. Test

Open the published app or preview in a new browser tab, not inside the editor, and select **Continue with Google**. Choose your Google account and confirm you arrive at your dashboard.

Existing accounts keep their roles; new accounts use the existing account-creation rules.