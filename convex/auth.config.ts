// Clerk issues the JWTs Convex trusts. In Clerk: create a JWT template named "convex",
// then set CLERK_JWT_ISSUER_DOMAIN in the Convex dashboard (Settings > Environment variables).
export default {
  providers: [{ domain: process.env.CLERK_JWT_ISSUER_DOMAIN!, applicationID: "convex" }],
};
