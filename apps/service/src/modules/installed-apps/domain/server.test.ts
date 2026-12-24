import { describe, expect, it } from "vitest";
import {
  addServer,
  changeServer,
  confirmHostKey,
  serverState,
  testServer,
  type HostKey,
  type Server,
  type TestedServer,
} from "./server.js";
import { ANOTHER_ED25519_KEY, ED25519_KEY, RSA_KEY } from "./server.fixtures.js";

const ANN = { userId: "ann", name: "Ann" };
const GIVEN = { name: "home-server", address: "home-server.lan", port: 22 };

function at(minute: number): Date {
  return new Date(Date.UTC(2026, 11, 24, 12, minute));
}

function answered(minute: number, ...hostKeys: [HostKey, ...HostKey[]]): TestedServer {
  return { answer: { kind: "answered", hostKeys }, testedAt: at(minute) };
}

function silent(minute: number): TestedServer {
  return {
    answer: { kind: "unreachable", reason: "Nothing answers on port 22." },
    testedAt: at(minute),
  };
}

function confirmedServer(): Server {
  const { server } = addServer("home", GIVEN, answered(0, ED25519_KEY, RSA_KEY), ANN);
  return confirmHostKey(server, ED25519_KEY.fingerprint, ANN, at(1)).server;
}

function tested(server: Server, test: TestedServer): Server {
  return testServer(server, server, test)?.server ?? server;
}

describe("a Server's host key", () => {
  it("waits for the user as the Server is added, and is trusted once confirmed", () => {
    const { server } = addServer("home", GIVEN, answered(0, ED25519_KEY), ANN);

    expect(serverState(server)).toBe("host-key-not-confirmed");
    expect(server.confirmedHostKey).toBeNull();
    expect(serverState(confirmedServer())).toBe("reachable");
    expect(confirmedServer().confirmedHostKey).toEqual({
      ...ED25519_KEY,
      confirmedAt: at(1),
      confirmedBy: ANN,
    });
  });

  it("is another one until the user confirms the new one, the old staying the confirmed one", () => {
    const changed = tested(confirmedServer(), answered(2, RSA_KEY, ANOTHER_ED25519_KEY));

    expect(serverState(changed)).toBe("host-key-changed");
    expect(changed.confirmedHostKey?.key).toBe(ED25519_KEY.key);
    expect(changed.hostKeyToConfirm).toEqual(ANOTHER_ED25519_KEY);

    const confirmed = confirmHostKey(changed, ANOTHER_ED25519_KEY.fingerprint, ANN, at(3)).server;
    expect(serverState(confirmed)).toBe("reachable");
  });

  it("isn't confirmed by a fingerprint other than the one that waits", () => {
    const { server } = addServer("home", GIVEN, answered(0, ANOTHER_ED25519_KEY), ANN);

    expect(() => confirmHostKey(server, ED25519_KEY.fingerprint, ANN, at(1))).toThrow(
      "home-server answers with another host key now.",
    );
    expect(() => confirmHostKey(confirmedServer(), ED25519_KEY.fingerprint, ANN, at(1))).toThrow(
      "No host key of home-server waits",
    );
  });

  it("still waits after the Server went quiet", () => {
    const quiet = tested(tested(confirmedServer(), answered(2, ANOTHER_ED25519_KEY)), silent(3));

    expect(serverState(quiet)).toBe("unreachable");
    expect(quiet.hostKeyToConfirm).toEqual(ANOTHER_ED25519_KEY);
  });

  it("is forgotten with another address or port, and kept with another name", () => {
    const renamed = changeServer(
      confirmedServer(),
      { ...GIVEN, name: "attic" },
      answered(2, ED25519_KEY),
    ).server;
    expect(serverState(renamed)).toBe("reachable");

    const moved = changeServer(renamed, { ...GIVEN, port: 2222 }, answered(3, ED25519_KEY)).server;
    expect(serverState(moved)).toBe("host-key-not-confirmed");
  });
});

describe("a connection test", () => {
  it("says nothing of a Server that moved, or was tested again, meanwhile", () => {
    const server = tested(confirmedServer(), answered(5, ED25519_KEY));

    expect(testServer(server, { ...GIVEN, port: 2222 }, silent(6))).toBeUndefined();
    expect(testServer(server, GIVEN, silent(4))).toBeUndefined();
  });
});
