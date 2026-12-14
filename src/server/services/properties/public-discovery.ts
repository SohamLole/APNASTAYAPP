import "server-only";
import { logServerError } from "@/server/security/diagnostics";
import {
  getHomepagePublicProperties,
  getPublishedProperty,
} from "@/server/repositories/public-properties";
import type { PublicProperty } from "@/domain/discovery/public-property";

export type DiscoveryResult =
  | { status: "ready"; properties: PublicProperty[] }
  | { status: "unavailable"; properties: [] };

export async function loadPublicDiscovery(
  slug?: string,
): Promise<DiscoveryResult> {
  try {
    if (slug !== undefined) {
      const property = await getPublishedProperty(slug);
      return { status: "ready", properties: property ? [property] : [] };
    }
    return { status: "ready", properties: await getHomepagePublicProperties() };
  } catch (error) {
    // Driver messages can contain SQL, credentials and private IDs; log codes only.
    logServerError("public_discovery_unavailable", error);
    return { status: "unavailable", properties: [] };
  }
}
