# Files of `apps/service/src/modules/users`

Written whole by `npm run maps` from the code; never edit it. What the folder is for is in [MAP.md](MAP.md).

## ./

- `index.fixtures.ts`: A_PASSWORD, UserForTests, addUser, signedInCookie, authenticatorCodeOf, turnOnAuthenticator, newSetupToken, send, setCookieOf, startUsersApplication, UsersApplication
- `linked-identities.fixtures.ts`: OfficeWithProvider, OfficeWithOpenIdConnect, startWithFakeProvider, startWithFakeGoogle, startWithFakeOpenIdConnect, cookieNamed, stateOf, backFromProvider, startLinking, linkAt, startSignIn, continueAt, locationOf
- `passkeys.fixtures.ts`: PageAt, atLocalhost, atLoopbackIp, atPublicAddress, sendFrom, signedInAt, addingOptions, addPasskey, SoftwareAuthenticator
- `users-application.fixtures.ts`: PUBLIC_ADDRESS, testPasswordHashing, UsersApplication, UsersApplicationOptions, startUsersApplication, newSetupToken, Sent, Answer, send, setCookieOf
- `users.module.ts`: UsersModuleOptions, UsersModule

## adapters/

- `arctic-token-calls.ts`: requestTokens, outcomeOfArcticError
- Tests: arctic-token-calls.test.ts

## adapters/crypto/

- `scrypt-password-hashing.ts`: ScryptPasswordHashing
- Tests: scrypt-password-hashing.test.ts

## adapters/fake/

- `fake-identity-provider.fixtures.ts`: FAKE_AUTHORIZE_URL, FakeIdentityProvider, FakeGoogleIdentityProvider, FakeOpenIdConnectIdentityProvider

## adapters/github/

- `github-identity-provider.ts`: GitHubIdentityProvider
- Tests: github-identity-provider.test.ts

## adapters/google/

- `google-identity-provider.ts`: GoogleIdentityProvider
- Tests: google-identity-provider.test.ts

## adapters/http/

- `account.controller.ts`: AccountController
- `cookie-signed-in-requests.ts`: CookieSignedInRequests
- `first-run-setup.controller.ts`: FirstRunSetupController
- `google-client.controller.ts`: GoogleClientController
- `identity-callback-urls.ts`: pageOriginOf, identityCallbackUrlOf, identityCallbackUrlsOf
- `identity-sign-in.controller.ts`: IdentitySignInController
- `identity-trip-cookie.ts`: IDENTITY_TRIP_COOKIE, identityTripCookie, clearedIdentityTripCookie
- `linked-identities.controller.ts`: LinkedIdentitiesController
- `openid-connect-provider.controller.ts`: OpenIdConnectProviderController
- `passkey-ceremony-cookie.ts`: PASSKEY_CEREMONY_COOKIE, passkeyCeremonyCookie, clearedPasskeyCeremonyCookie
- `passkey-messages.ts`: ceremonyAnswerOf, passkeyMessageOf
- `passkey-sign-in.controller.ts`: PasskeySignInController
- `passkeys.controller.ts`: PasskeysController
- `sign-in-answers.ts`: answerSignIn, redirectSignIn
- `sign-in-cookie.ts`: SIGN_IN_COOKIE, PENDING_SIGN_IN_COOKIE, signInCookie, clearedSignInCookie, pendingSignInCookie, clearedPendingSignInCookie, signInTokenOf, pendingSignInTokenOf, cookieValueOf
- `sign-in-request.ts`: addressKindOf, pageAddressOf, signInRequestOf
- `sign-in-starts.ts`: SIGN_IN_STARTS_AT_ONCE, SIGN_IN_START_EVERY_MS, TOO_MANY_SIGN_IN_STARTS, SignInStarts
- `sign-in.controller.ts`: SignInController
- `user-refusals.filter.ts`: UserRefusalsFilter
- `users.controller.ts`: UsersController
- Tests: account.controller.test.ts, authenticator.test.ts, first-run-setup.controller.test.ts, google-client.controller.test.ts, google-sign-in.test.ts, identity-sign-in.controller.test.ts, linked-identities.controller.test.ts, openid-connect-provider.controller.test.ts, openid-connect-sign-in.test.ts, passkey-sign-in.controller.test.ts, passkeys.controller.test.ts, sign-in-answers.test.ts, sign-in.controller.test.ts, users.controller.test.ts

## adapters/in-memory/

- `in-memory-pending-ceremonies.ts`: PENDING_CEREMONIES_CAP, InMemoryPendingCeremonies
- Tests: in-memory-pending-ceremonies.test.ts

## adapters/openid-connect/

- `fetch-openid-connect-discovery.ts`: DISCOVERY_TIMEOUT_MS, FetchOpenIdConnectDiscovery
- `openid-connect-identity-provider.ts`: OpenIdConnectIdentityProvider
- Tests: fetch-openid-connect-discovery.test.ts, openid-connect-identity-provider.test.ts

## adapters/postgres/

- `first-run-setup.schema.ts`: firstRunSetup
- `google-client.schema.ts`: googleClient
- `linked-identities.schema.ts`: linkedIdentities
- `openid-connect-provider.schema.ts`: openIdConnectProvider
- `passkeys.schema.ts`: passkeys
- `postgres-authenticator-repository.ts`: PostgresAuthenticatorRepository
- `postgres-first-run-setup-repository.ts`: firstRunSetupRowOf, PostgresFirstRunSetupRepository
- `postgres-google-client-repository.ts`: PostgresGoogleClientRepository
- `postgres-linked-identity-repository.ts`: PostgresLinkedIdentityRepository
- `postgres-openid-connect-provider-repository.ts`: PostgresOpenIdConnectProviderRepository
- `postgres-passkey-repository.ts`: PostgresPasskeyRepository
- `postgres-pending-sign-in-repository.ts`: PostgresPendingSignInRepository
- `postgres-signed-in-device-repository.ts`: PostgresSignedInDeviceRepository
- `postgres-user-repository.ts`: PostgresUserRepository
- `users.schema.ts`: users, signedInDevices, earlierRecordsClaimed, authenticators, recoveryCodes, pendingSignIns
- Tests: postgres-google-client-repository.test.ts, postgres-openid-connect-provider-repository.test.ts, postgres-passkey-repository.test.ts

## adapters/second-steps/

- `authenticator-second-step.ts`: AuthenticatorSecondStep

## adapters/webauthn/

- `simple-webauthn-passkey-ceremonies.ts`: SimpleWebAuthnPasskeyCeremonies
- `software-authenticator.fixtures.ts`: Tampering, SoftwareAuthenticator

## adapters/websocket/

- `user-web-events.ts`: UserWebEvents

## application/

- `accounts.ts`: PasswordChange, Accounts
- `authenticator-codes.ts`: CodeAnswer, AuthenticatorCodes
- `authenticators.ts`: AuthenticatorState, AuthenticatorSetup, Authenticators
- `code-sign-in.ts`: CodeSignIn
- `earlier-records-claims.ts`: EarlierRecordsClaims
- `first-password.ts`: FirstPasswordRequest, FirstPassword
- `first-run-setup.ts`: TokenAtStart, FirstRunSetupOptions, FirstRunSetup
- `first-user.ts`: FirstUser
- `google-clients.ts`: GoogleClientShown, GoogleClients
- `identity-providers.ts`: IdentityProviders
- `identity-sign-ins.ts`: IdentitySignInStart, ProviderReturn, ReturningBrowser, IdentityReturnOutcome, IdentitySignIns
- `identity-trips.ts`: IDENTITY_TRIPS_CAP, StartedTrip, NewTrip, IdentityTrips
- `linked-identities.ts`: ProviderLink, LinkedIdentities, refused
- `one-time-passwords.ts`: newOneTimePassword
- `openid-connect-providers.ts`: OpenIdConnectProviderShown, OpenIdConnectProviders
- `passkey-sign-in.ts`: PasskeySignInStart, PasskeySignIn
- `passkeys.ts`: Passkeys
- `password-checks.ts`: PasswordChecks
- `password-sign-in.ts`: PasswordSignIn
- `passwords.ts`: Passwords
- `pending-sign-ins.ts`: PendingSignIns
- `recovery-code-secrets.ts`: newRecoveryCodes, recoveryCodeHashOf
- `sign-in-tokens.ts`: newSignInToken, tokenHashOf
- `sign-in-ways.ts`: OfferedWay, UnavailableWay, WaysAt, SignInWays
- `sign-ins.ts`: SignedInOutcome, SignInOutcome, SignIns
- `signed-in-devices.ts`: NewSignedInDevice, SignedInDevices
- `unknown-email-tries.ts`: UnknownEmailTries
- `user-wrong-tries.ts`: TakenTry, UserWrongTries
- `users.ts`: AddedUser, Users
- Tests: earlier-records-claims.test.ts, password-sign-in.test.ts, sign-ins.test.ts

## domain/

- `address-kind.ts`: AddressKind, ADDRESS_KINDS
- `authenticator.ts`: Authenticator, isOn, timeStepAt, matchingStep, keyUriOf
- `first-run-setup.ts`: FirstRunSetupState, BasicsState, NO_FIRST_RUN_SETUP, isTokenWaiting, basicsOf, withSetupToken, afterFirstUser, withBasicsClosed
- `google-client.ts`: GoogleClient, GoogleClientEntry, googleClientOf
- `identity-refused.ts`: IdentityRefusal, IdentityRefused
- `identity-trip.ts`: IDENTITY_TRIP_MS, TripPurpose, IdentityTrip, isUnderway, ownPathOr
- `linked-identity.ts`: IdentityProviderId, providerNameOf, ProviderIdentity, LinkedIdentity, linkedIdentityOf, signedInWith
- `one-time-password.ts`: ONE_TIME_PASSWORD_ALPHABET, ONE_TIME_PASSWORD_LENGTH, groupedOneTimePassword, oneTimePasswordAsTyped
- `openid-connect-provider.ts`: OpenIdConnectProvider, OpenIdConnectProviderEntry, DiscoveredProvider, NAME_MAX_LENGTH, openIdConnectEntryOf, openIdConnectProviderOf, isAnotherIssuer, isSecureEnough
- `page-address.ts`: PageAddress
- `passkey.ts`: Passkey, NewCredential, PASSKEY_NAME_MAX_LENGTH, passkeyNameProblems, passkeyOf, renamed, usedAt, isPossibleClone, userHandleOf
- `pending-ceremony.ts`: PendingCeremony, addingCeremonyOf, signingInCeremonyOf, isPending, sameRelyingParty
- `pending-sign-in.ts`: PendingSignIn, PENDING_SIGN_IN_SECONDS, pendingSignInOf, isPending
- `recovery-code.ts`: RECOVERY_CODE_COUNT, RECOVERY_CODE_ALPHABET, RECOVERY_CODE_LENGTH, shownRecoveryCode, normalisedRecoveryCode
- `relying-party.ts`: RelyingParty, RelyingPartyAt, relyingPartyAt, PasskeyAt, passkeyAt
- `setup-token.ts`: SETUP_TOKEN_LENGTH, SETUP_TOKEN_ALPHABET, shownSetupToken, setupTokenAsTyped
- `sign-in-refused.ts`: SignInRefusal, TriedWith, SignInRefused
- `sign-in-way.ts`: SignInWayKind, WayUnavailableReason, WayUnavailable, SignInWay, PASSWORD_WAY, secureNameMissingAt, PASSKEY_WAY
- `signed-in-device.ts`: SignedInDevice, SignInRequest, signedInDeviceOf, isSignedIn, seenAt
- `user-events.ts`: UserCreated, UserChanged, UserRemoved, SignedIn, SignedOut, PasswordSet, AuthenticatorSetUp, AuthenticatorRemoved, RecoveryCodesMade, RecoveryCodeUsed, PasskeyAdded, PasskeyRenamed, PasskeyRemoved, IdentityLinked, IdentityUnlinked, GoogleClientSaved, GoogleClientRemoved, OpenIdConnectProviderSaved, OpenIdConnectProviderRemoved, SetupTokenMade, FirstRunBasicsClosed
- `user-refused.ts`: UserRefused, FirstUserExists, UserNotFound, PendingSignInEnded, UserIdNotFound, SignedInDeviceNotFound, PasskeyNotFound, LinkedIdentityNotFound, SetupTokenRefused
- `user.ts`: User, Appearance, DEFAULT_APPEARANCE, Profile, NewUser, newUserProblems, profileProblems, passwordProblems, keptEmail, sameEmail, userOf, addedUserOf, withPassword, withOneTimePassword, isWaitingForFirstSignIn, isOneTimePasswordExpired, withProfile, withAppearance, removalProblems, removed
- `wrong-tries.ts`: WrongTries, NO_WRONG_TRIES, tryRefusal, afterWrongTry, wrongTryAnswer
- Tests: openid-connect-provider.test.ts, relying-party.test.ts

## ports/

- `authenticator-repository.ts`: AuthenticatorRepository
- `first-run-setup-repository.ts`: FirstRunSetupRepository
- `google-client-repository.fixtures.ts`: InMemoryGoogleClientRepository, googleClientForTests
- `google-client-repository.ts`: GoogleClientRepository
- `identity-provider.ts`: IdentityAuthorization, IdentityReturn, ProviderAnswer, IdentityProvider, IdentityProviderFailed
- `linked-identity-repository.ts`: LinkedIdentityRepository
- `openid-connect-discovery.fixtures.ts`: FakeOpenIdConnectDiscovery, openIdConnectDiscoveryForTests
- `openid-connect-discovery.ts`: OpenIdConnectDiscovery, OpenIdConnectDiscoveryFailed
- `openid-connect-provider-repository.fixtures.ts`: InMemoryOpenIdConnectProviderRepository, openIdConnectProviderForTests
- `openid-connect-provider-repository.ts`: OpenIdConnectProviderRepository
- `passkey-ceremonies.ts`: CeremonyStart, CeremonyAnswer, PasskeyCeremonies
- `passkey-repository.ts`: PasskeyRepository
- `password-hashing.ts`: PasswordHashing
- `pending-ceremonies.ts`: PendingCeremonies
- `pending-sign-in-repository.ts`: PendingSignInRepository
- `second-steps.ts`: SecondStep, SecondSteps
- `signed-in-device-repository.ts`: DeviceWithUserName, SignedInDeviceRepository
- `user-repository.ts`: RemovedUser, UserRepository
