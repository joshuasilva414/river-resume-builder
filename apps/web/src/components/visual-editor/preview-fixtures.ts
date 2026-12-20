import type {
  ContentGroup,
  ContentNode,
  FieldValue,
  Resume,
  VisualTemplate,
} from "@river/domain/workspace";

const sampleId = (path: string) => {
  let hash = 14695981039346656037n;
  for (const character of path) {
    hash ^= BigInt(character.charCodeAt(0));
    hash = BigInt.asUintN(64, hash * 1099511628211n);
  }
  return `sample:${hash.toString(16)}`;
};
/** Fictional design samples are projections only and must never be persisted as candidate facts. */
export function templatePreview(template: VisualTemplate, count: number): Resume {
  const value = (
    key: string,
    label: string,
    type: FieldValue["kind"],
    entry: number,
    item: number,
    definitionId: string,
  ): FieldValue => {
    if (type === "date") {
      const end = key.toLowerCase().includes("end");
      const study = definitionId === "education";
      if (!study && !entry && end) return { kind: type, value: { precision: "present" } };
      const year = (study ? 2017 : 2023) - entry * 2;
      return {
        kind: type,
        value: study
          ? { precision: "year", year: end ? year + 2 : year }
          : { precision: "month", year: end ? year + 2 : year, month: end ? 3 : 4 },
      };
    }
    if (type === "number") return { kind: type, value: 3.8 };
    if (type === "boolean") return { kind: type, value: true };
    if (type === "link") {
      const name = ["Portfolio", "Projects", "Writing"][item] ?? label;
      return {
        kind: type,
        value:
          key === "email"
            ? { label: "maya@example.com", href: "mailto:maya@example.com" }
            : { label: name, href: `https://example.com/${item}` },
      };
    }
    if (type === "skill")
      return { kind: type, value: ["TypeScript", "React", "Accessibility"][item] ?? label };
    const samples = new Map([
      ["name", "Maya Chen"],
      ["phone", "(512) 555-0138"],
      ["location", ["Austin, TX", "Remote", "Denver, CO"][entry]],
      ["employer", ["Northstar Studio", "Civic Tools", "Meadow Labs"][entry]],
      ["role", ["Software Engineer", "Front-end Developer", "Engineering Intern"][entry]],
      [
        "institution",
        ["Lakeside University", "Central Design Institute", "Oak Hill College"][entry],
      ],
      [
        "degree",
        [
          "B.S. in Computer Science",
          "Certificate in Interaction Design",
          "Coursework in Mathematics",
        ][entry],
      ],
      ["summary", "Software engineer building accessible tools for designers and product teams."],
      [
        "highlights",
        [
          "Built accessible onboarding with React and TypeScript.",
          "Connected customer workflows to a REST API.",
          "Reduced load time on the reporting dashboard by 40%.",
          "Introduced automated tests for keyboard navigation.",
          "Tested new features with teachers in three school districts.",
          "Documented form patterns in a shared component library.",
          "Built a scheduling prototype with the design team.",
          "Developed charts for a community survey.",
          "Wrote a guide to local development for new contributors.",
        ][entry * 3 + item],
      ],
      [
        "details",
        [
          "Studied human-computer interaction and distributed systems.",
          "Led weekly workshops for the campus programming club.",
          "Presented a capstone project on accessible navigation.",
        ][(item + entry) % 3],
      ],
    ]);
    const text = samples.get(key) ?? `Sample ${label.toLowerCase()}`;
    return { kind: type, value: [{ text }] };
  };
  const group = (definitionId: string, key: string, path: string, index = 0): ContentGroup => {
    const definition = template.definitions.find((item) => item.id === definitionId);
    if (!definition) throw Error("Missing sample definition");
    const children = definition.fields.flatMap((field): ContentNode[] =>
      Array.from({ length: field.repeat ? count : 1 }, (_, i) => {
        const id = sampleId(`${path}/${field.id}/${i}`);
        return field.type === "group" && field.definitionId
          ? group(field.definitionId, field.key, id, i)
          : {
              kind: "field",
              id,
              key: field.key,
              label: field.label,
              factIds: [],
              value: value(
                field.key,
                field.label,
                field.type === "group" ? "text" : field.type,
                index,
                i,
                definitionId,
              ),
            };
      }),
    );
    return {
      kind: "group",
      id: sampleId(path),
      key,
      label: definition.label,
      definitionId,
      children,
    };
  };
  return {
    version: 1,
    name: "Fictional design preview",
    template: { id: "preview", revision: 0, document: template },
    job: null,
    unused: [],
    sections: template.sections.map((section) => ({
      ...group(section.definitionId, section.key, section.id),
      label: section.label,
    })),
  };
}
