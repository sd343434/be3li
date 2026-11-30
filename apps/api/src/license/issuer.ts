/**
 * Who signs this copy's licences. Empty = this copy needs no activation
 * (the owner's own installations and the demo). `scripts/package.sh` fills
 * both values in the package that is sold, from the licence server.
 */
export const LICENSE_ISSUER_DEFAULT = { publicKey: '', url: '' };

export type LicenseIssuer = typeof LICENSE_ISSUER_DEFAULT;
export const LICENSE_ISSUER = 'LICENSE_ISSUER';
