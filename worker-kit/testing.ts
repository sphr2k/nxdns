import { exportJWK, generateKeyPair, SignJWT } from "jose";

/** Stands in for Cloudflare Access: signs tokens and publishes the key that they are checked with. */
export async function createTestAccess() {
  const issuer = "https://team.cloudflareaccess.com";
  const audience = "audience";
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "1", alg: "RS256" };
  return {
    /** Variables of the Worker. */
    env: { ACCESS_ISSUER: issuer, ACCESS_AUD: audience },
    /** The test has to answer this URL with these keys. */
    certs: { url: `${issuer}/cdn-cgi/access/certs`, body: { keys: [jwk] } },
    createToken: (claims: { aud?: string; iss?: string; exp?: string } = {}, key = privateKey) =>
      new SignJWT()
        .setProtectedHeader({ alg: "RS256", kid: "1" })
        .setIssuer(claims.iss ?? issuer)
        .setAudience(claims.aud ?? audience)
        .setExpirationTime(claims.exp ?? "1h")
        .sign(key),
  };
}
