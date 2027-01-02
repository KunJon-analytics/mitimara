export type AdoptionProofIdentity = {
  guardianName: string | null;
  referrerUsername: string | null;
};

export function buildAdoptionProofIdentity(input: {
  isAnonymous: boolean;
  username: string | null | undefined;
}): AdoptionProofIdentity {
  if (input.isAnonymous) {
    return {
      guardianName: "Anonymous Guardian",
      referrerUsername: null,
    };
  }
  const username = input.username?.trim().replace(/^@+/, "") ?? "";
  return {
    guardianName: username ? `@${username}` : null,
    referrerUsername: username || null,
  };
}
