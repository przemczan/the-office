# Files of `apps/service/src/modules/office-identity`

Written whole by `npm run maps` from the code; never edit it. What the folder is for is in [MAP.md](MAP.md).

## ./

- `index.domain.ts`: GITHUB_ED25519, hostKeyOf, HostKey
- `index.fixtures.ts`: startFakeGitHubMeta, NoHostKeyScanner, officeIdentityForTests, userCredentials, UserCredentials
- `office-identity-http.module.ts`: OfficeIdentityHttpModule
- `office-identity.module.ts`: GitIdentityModule, GitHubUserTokenOptions, GitHubUserTokenModule

## adapters/http/

- `office-identity.controller.ts`: OfficeIdentityController
- Tests: office-identity.controller.full.test.ts, office-identity.controller.test.ts

## adapters/ssh/

- `ssh-keyscan.ts`: SshKeyscan, keysFromKeyscan
- Tests: ssh-keyscan.test.ts

## application/

- `fake-github-meta.fixtures.ts`: FakeGitHubMeta, startFakeGitHubMeta
- `git-credential-helper.ts`: GitCredentialAnswer, GitCredentialGrant, GIT_CREDENTIAL_SECRET_VARIABLE, GitCredentialHelper
- `identity-folder.ts`: IdentityFolder
- `office-git-home.ts`: UserGlobalConfig, userGlobalConfig, OfficeGitHome
- `office-identity-github.fixtures.ts`: run, TOKEN, COMMIT_AS, TestUserToken, bareRepositoryWithOneCommit, basic, gitCommand
- `office-identity.fixtures.ts`: NoHostKeyScanner, officeIdentityForTests
- `office-identity.ts`: GitCommandIdentity, SshFiles, OfficeIdentity, GitHome, gitCommandIdentity
- `office-known-hosts.ts`: HostKeyRefused, OfficeKnownHosts
- `office-ssh-key.ts`: OfficeSshKey
- `sh-words.ts`: shellQuoted
- `token-git-server.fixtures.ts`: TokenGitServer, startTokenGitServer
- `user-credentials.fixtures.ts`: UserCredentials, USER_NAME, USER_LFS_CONCURRENT_TRANSFERS, USER_IGNORED_EXTENSION, userCredentials, repositoryWithLfsPointer, isGitLfsInstalled, FakeGitHttpServer, startFakeGitHttpServer
- Tests: office-identity-github.full.test.ts, office-identity-github.test.ts, office-identity.full.test.ts, office-identity.test.ts, office-known-hosts.full.test.ts, office-known-hosts.test.ts, office-ssh-key.full.test.ts, office-ssh-key.test.ts

## domain/

- `git-remote.ts`: SSH_PORT, GitRemote, parseGitRemote
- `github-host-key.ts`: GITHUB_ED25519
- `host-keys.ts`: HostKey, hostKeyOf, knownHostName, knownHostsLine, SshHost, TrustedHost, trustedHostNames, trustedHostKeys
- `remote-needs.ts`: GITHUB_SIGN_IN, MissingForSsh, RemoteNeeds
- Tests: git-remote.full.test.ts

## ports/

- `github-user-token.ts`: GitHubUserToken
- `host-key-scanner.ts`: HostKeyScanner
