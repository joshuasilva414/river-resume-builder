import { ApplicationError } from "@river/domain";
import { DomUtils, parseDocument } from "htmlparser2";
import { z } from "zod";

type Nodes = ReturnType<typeof parseDocument>["children"];

const block = /^(?:article|br|div|h[1-6]|hr|li|p|section|tr|ul|ol)$/;
const skip = /^(?:button|form|nav|noscript|script|style|svg|template)$/;

// Only return plain text. Preserve section and list boundaries in the editable description.
function plainText(nodes: Nodes) {
  const parts: string[] = [];
  function visit(children: Nodes, depth: number) {
    if (depth > 80) throw Error("Excessive nesting");
    for (const child of children) {
      if (child.type === "text") parts.push(child.data);
      if (child.type !== "tag" || skip.test(child.name) || "hidden" in child.attribs) continue;
      if (block.test(child.name)) parts.push("\n");
      if (child.name === "li") parts.push("• ");
      visit(child.children, depth + 1);
      if (block.test(child.name)) parts.push("\n");
    }
  }
  visit(nodes, 0);
  return parts
    .join("")
    .replace(/[ \t\r\u00a0]+/g, " ")
    .replace(/ *\n(?: *\n)* */g, "\n")
    .replace(/^•\n/gm, "• ")
    .trim();
}

const named = z
  .union([z.string(), z.object({ name: z.string() })])
  .transform((value) => (typeof value === "string" ? value : value.name));
const place = z
  .object({
    name: z.string().nullish(),
    address: z
      .union([
        z.string(),
        z.object({
          addressLocality: z.string().nullish(),
          addressRegion: z.string().nullish(),
          addressCountry: named.nullish(),
        }),
      ])
      .optional(),
  })
  .transform(({ address, name }) => {
    if (typeof address === "string") return address;
    return (
      [address?.addressLocality, address?.addressRegion, address?.addressCountry]
        .filter(Boolean)
        .join(", ") ||
      name ||
      ""
    );
  });
const postingSchema = z.object({
  title: z.string().catch(""),
  description: z.string().catch(""),
  hiringOrganization: named.catch(""),
  jobLocation: z
    .union([place, z.array(place), z.string()])
    .optional()
    .catch(undefined),
  jobLocationType: z.string().catch(""),
  applicantLocationRequirements: z
    .union([named, z.array(named)])
    .optional()
    .catch(undefined),
});

function structuredPosting(nodes: Nodes) {
  const scripts = DomUtils.findAll(
    (node) => node.name === "script" && node.attribs.type?.toLowerCase() === "application/ld+json",
    nodes,
  );
  for (const script of scripts) {
    let data: unknown;
    try {
      data = JSON.parse(DomUtils.textContent(script));
    } catch {
      continue;
    }
    // Publishers can put JobPosting alongside unrelated metadata or inside an @graph.
    const items: unknown[] = [data];
    for (const item of items) {
      if (!item || typeof item !== "object") continue;
      if (Array.isArray(item)) {
        for (const entry of item) items.push(entry);
      } else if ("@graph" in item) items.push(item["@graph"]);
      if (!("@type" in item)) continue;
      const type = item["@type"];
      if (type === "JobPosting" || (Array.isArray(type) && type.includes("JobPosting")))
        return postingSchema.parse(item);
    }
  }
}

export function parseJobPosting(html: string) {
  const { children } = parseDocument(html);
  const job = structuredPosting(children);
  const field = (...names: string[]) => {
    const node = DomUtils.findOne(
      ({ attribs }) =>
        [
          attribs.id,
          attribs.itemprop,
          attribs["data-automation-id"],
          ...(attribs.class?.split(/\s+/) ?? []),
        ].some((value) => value && names.includes(value)),
      children,
    );
    return node ? plainText(node.children) : "";
  };
  const tag = (name: string) =>
    plainText(DomUtils.findOne((node) => node.name === name, children)?.children ?? []);
  const title = tag("title");
  const greenhouse = /^Job Application for (.+) at (.+)$/i.exec(title);
  const lever = field("posting-headline");
  const role = job?.title || tag("h1") || greenhouse?.[1] || lever.split("\n")[0] || "";
  const company =
    job?.hiringOrganization ||
    greenhouse?.[2] ||
    field("hiringOrganization", "topcard__org-name-link") ||
    (lever && role && title.endsWith(` - ${role}`) ? title.slice(0, -role.length - 3) : "");
  const remote = job?.jobLocationType.toUpperCase() === "TELECOMMUTE";
  const places = job?.jobLocation || job?.applicantLocationRequirements;
  const location =
    [...new Set([remote ? "Remote" : "", ...[places].flat()])].filter(Boolean).join(" · ") ||
    field(
      "job__location",
      "jobLocation",
      "jobLocationText",
      "location",
      "posting-category-location",
      "topcard__flavor--bullet",
    );
  const description =
    (job?.description && plainText(parseDocument(job.description).children)) ||
    field(
      "job__description",
      "job-description",
      "jobDescription",
      "jobDescriptionText",
      "jobDescriptionTextContainer",
      "show-more-less-html__markup",
      "description",
    ) ||
    (lever && field("posting-page"));
  if (!description)
    throw new ApplicationError({
      code: "InvalidInput",
      message:
        "River couldn’t find a job description. Try a direct posting link or paste the description below.",
    });
  if (description.length > 200000)
    throw new ApplicationError({
      code: "InvalidInput",
      message: "This description is too long. Paste up to 200,000 characters below.",
    });
  const short = (text: string) => text.replace(/\s+/g, " ").trim().slice(0, 200);
  return {
    details: { role: short(role), company: short(company), location: short(location) },
    description,
  };
}
