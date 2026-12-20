import { z } from "zod";

/**
 * What a browser may hand the server when it turns notifications on.
 *
 * The server later sends a request to `endpoint`, so a made-up address would
 * let a user make this server call any machine, including ones inside its own
 * network. Only the push services of the browsers we support are accepted, over
 * HTTPS, on the normal port, without a user name in the address.
 */
const PUSH_HOSTS: readonly RegExp[] = [
  /^fcm\.googleapis\.com$/, // Chrome, Edge on Android, Samsung Internet, Opera
  /^jmt\d{1,3}\.google\.com$/, // Chrome, newer Google hosts
  /^(?:[a-z0-9-]+\.)+push\.services\.mozilla\.com$|^push\.services\.mozilla\.com$/, // Firefox
  /^(?:[a-z0-9-]+\.)*push\.apple\.com$/, // Safari and apps installed on iPhone or iPad
  /^(?:[a-z0-9-]+\.)+notify\.windows\.com$/, // Edge on Windows
];

export function isPushServiceEndpoint(value: string): boolean {
  let url: URL;

  try {
    url = new URL(value);
  } catch {
    return false;
  }

  return (
    url.protocol === "https:" &&
    url.port === "" &&
    url.username === "" &&
    url.password === "" &&
    PUSH_HOSTS.some((host) => host.test(url.hostname))
  );
}

/** Base64url text that decodes to exactly `bytes` bytes, as web push keys must. */
const base64UrlOfBytes = (bytes: number) =>
  z
    .string()
    .max(200)
    .regex(/^[A-Za-z0-9_-]+={0,2}$/)
    .refine((value) => Buffer.from(value, "base64url").length === bytes);

export const endpointSchema = z.string().max(2000).refine(isPushServiceEndpoint);

export const subscriptionSchema = z.object({
  endpoint: endpointSchema,
  keys: z.object({
    /** The browser's public key: an uncompressed P-256 point. */
    p256dh: base64UrlOfBytes(65),
    /** The browser's authentication secret. */
    auth: base64UrlOfBytes(16),
  }),
});

export type PushSubscriptionInput = z.infer<typeof subscriptionSchema>;
