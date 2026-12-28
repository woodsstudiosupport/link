# Link Cloud · 0.2 Alpha

The web workspace and separate Windows Link Cloud companion are designed for **https://linkscloud.pages.dev** (not a substitute preview hostname). Local Link Studio remains entirely usable offline. Cloud is opt-in.

## Provisioning on Cloudflare (one-time)

Use the existing Woods Studio Cloudflare account, but create a **separate** D1 database for Link. Do not modify or reuse Forma or Nori databases.

From the repo root in PowerShell (Node.js 22+):

```powershell
cd cloud
npx wrangler login
npx wrangler pages project create linkscloud --production-branch main
npx wrangler d1 create link-cloud
Copy-Item wrangler.jsonc.example wrangler.jsonc
notepad wrangler.jsonc
```

Insert the new D1 database UUID into the local Wrangler file. Leave the placeholder client ID until Forma registration. If the requested Pages name is unavailable, stop rather than silently deploying to a different hostname; exact redirect/origin checks intentionally reject other hosts. If Pages already exists, do **not** create another project; use its existing production config.

```powershell
npx wrangler d1 migrations apply LINK_DB --remote
npx wrangler pages deploy public --project-name linkscloud --branch main
```

The landing page and privacy notice are available during setup. Protected endpoints fail closed until the DB and valid Forma client ID are configured. Alternatively connect the GitHub repository through Pages using the production branch main, root directory cloud, no build command, and output directory public. Bind LINK_DB in Settings > Bindings and apply migration 0001_link.sql to that dedicated database. Do not deploy the repository root.

## Forma Connect Studio registration

Link uses the existing Forma Connect Studio provider from Materials, not the Store's fixed client or Nori's fixed exchange. The exact callback and scope requirements are:

- Name: **Link Studio Cloud**
- Description: Private Arduino and hosted Link projects, PC pairing and explicit project sync.
- Redirect URI: **https://linkscloud.pages.dev/auth/callback**
- Privacy: **https://linkscloud.pages.dev/privacy.html**
- Scopes: **openid profile** (no email or offline_access)
- Code flow: authorization code / S256 PKCE / public client (no client secret).

For first-party registration, an operator must add the exact Link origin to the existing approved Forma Connect app origins while retaining all existing entries. For developer registration, use the public Identity Platform workflow, publish the supplied proof file at /.well-known/forma-identity.txt, have the operator review and approve it. Do not reuse another app's client ID. Configure the returned forma-app-… ID in Link's local wrangler.jsonc or Pages production variables as FORMA_CLIENT_ID and redeploy.

The provider currently issues short-lived tokens and does not permit general application refresh tokens. Link validates the signed ES256 ID token (issuer, audience, nonce and expiry) and verifies matching userinfo. It discards Forma tokens and maintains a separate **30-minute** Link session (not silently extended). Sign-out or device disconnect revokes Link's own grants; revocation at Forma does not immediately revoke an already-created Link session, which expires within 30 minutes. Never enter Forma credentials into Link.

## Test the end-to-end flow

1. Open the Pages URL and /api/status. Check storage and forma are true; this checks local configuration, not the provider's live client approval.
2. Sign in with a real test Forma account on the official Forma pages and approve Link's scope. Confirm your name appears.
3. Create a native and a hosted project, edit and save. Sign in as a different test account; confirm neither project is visible.
4. In the web workspace, choose Connect a PC. Copy the one-time code and paste it into Link Cloud for Windows. The code is valid for at most five minutes and one use.
5. The companion lists the account's projects and reports a count of COM ports. It stores the scoped bearer in process memory, not a file. Closing it requires pairing again (the old device record expires with the parent session).
6. Download a project to a local folder, open in Link Studio, build and upload/run manually. Upload a local file into a new cloud project or explicitly replace an existing project; a revision conflict prevents overwriting concurrent edits.
7. Disconnect a PC in the web panel and verify subsequent desktop requests fail. Sign out and verify all paired PCs from that session lose access. Confirm the desktop never opens a remote shell or automatically executes a project.

## Build the separate Windows companion

Use Visual Studio Developer PowerShell:

```powershell
.\scripts\Build-Cloud.ps1
.\dist\Link-Cloud-win-x64\Link.Cloud.exe
```

The GitHub verification workflow publishes Link-Cloud-win-x64 and Link-Studio-win-x64 separately. The cloud app uses HTTPS only, does not open a local network listener and does not require Arduino CLI or Node.js. Local Studio handles Arduino compilation, USB and hosted apps.

## Alpha boundaries

Cloud projects are single .ino or .mjs files, up to 32 KiB, 50 per account. No remote firmware flashing, background code execution, private-network access, registry installation, or live serial mirroring from the website. Accounts remain isolated by the validated stable Forma subject. Do not publish real secrets in code. Set operational rate limits and backup/retention policies before public launch. Production verification requires a real approved Forma application, successful D1 migration, the real site and a Windows PC/UNO R3.
