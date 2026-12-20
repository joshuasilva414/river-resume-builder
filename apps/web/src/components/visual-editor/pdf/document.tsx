import { Document, Font, Link, Page, type Styles, Text, View } from "@react-pdf/renderer";
import type { ResolvedDocument, ResolvedNode, VisualStyle } from "@river/domain/workspace";
import { documentFonts } from "./fonts";

for (const family of documentFonts)
  Font.register({ family: family.family, fonts: family.fonts.map((font) => ({ ...font })) });
// Disabling automatic hyphens makes extracted text match the author's words across line wraps.
Font.registerHyphenationCallback((word) => [word]);
export const rendererIdentity = "river-react-pdf/3:4.9.0";
export function pdfStyle(style: VisualStyle): Styles[string] {
  return {
    fontFamily: style.fontFamily
      ? style.fontFamily === "serif"
        ? "River Serif"
        : "River Sans"
      : undefined,
    // React PDF computes unitless line height before inheritance. A node without a local
    // font size must inherit the computed height too, or it uses the library's 18 pt default.
    ...(style.fontSize === undefined ? {} : { fontSize: style.fontSize, lineHeight: 1.35 }),
    fontWeight: style.weight === "bold" ? 700 : style.weight ? 400 : undefined,
    fontStyle: style.italic ? "italic" : undefined,
    color: style.color,
    textAlign: style.align,
    gap: style.gap,
    padding: style.padding,
    flexGrow: style.grow,
    width: style.width,
    borderBottomWidth: style.borderBottom ? 0.5 : undefined,
    borderBottomColor: "#d5d8e1",
  };
}
function PdfNode({ node, inheritedSize }: { node: ResolvedNode; inheritedSize: number }) {
  const style = pdfStyle(node.style);
  const fontSize = node.style.fontSize ?? inheritedSize;
  if (node.kind === "text") {
    const text = (
      <Text
        style={node.bullet ? { flex: 1 } : style}
        orphans={2}
        widows={2}
        minPresenceAhead={node.style.borderBottom && !node.fieldKey ? 28 : undefined}
      >
        {node.spans.map((span, i) => {
          const childStyle: Styles[string] = {
            fontWeight: span.bold ? 700 : undefined,
            fontStyle: span.italic ? "italic" : undefined,
          };
          return span.href ? (
            <Link
              // biome-ignore lint/suspicious/noArrayIndexKey: A frozen PDF is rendered once and has no interactive span state.
              key={`${i}:${span.text}`}
              src={span.href}
              style={{
                ...childStyle,
                color: node.style.color ?? "#17191f",
                textDecoration: "underline",
              }}
            >
              {span.text}
            </Link>
          ) : (
            <Text // biome-ignore lint/suspicious/noArrayIndexKey: A frozen PDF is rendered once and has no interactive span state.
              key={`${i}:${span.text}`}
              style={childStyle}
            >
              {span.text}
            </Text>
          );
        })}
      </Text>
    );
    if (!node.bullet) return text;
    return (
      <View style={{ ...style, flexDirection: "row", gap: 0 }}>
        <Text style={{ width: fontSize * 0.9 }}>•</Text>
        {text}
      </View>
    );
  }
  return (
    <View
      style={{
        ...style,
        flexDirection: node.kind === "row" ? "row" : "column",
        ...(node.kind === "row" ? { alignItems: "baseline" } : {}),
        ...(node.kind === "row" && node.fieldKey ? { flexWrap: "wrap" } : {}),
      }}
      wrap={!node.style.keepTogether}
    >
      {node.children.map((child) => (
        <PdfNode key={child.id} node={child} inheritedSize={fontSize} />
      ))}
    </View>
  );
}
export function ResumePdf({ document, title }: { document: ResolvedDocument; title: string }) {
  return (
    <Document title={title} creator="River" producer={rendererIdentity} language="en-US">
      <Page
        size={document.page.size}
        style={{
          ...pdfStyle({ fontSize: 10, fontFamily: "sans", ...document.style }),
          padding: document.page.margin,
        }}
      >
        {document.children.map((node) => (
          <PdfNode key={node.id} node={node} inheritedSize={document.style.fontSize ?? 10} />
        ))}
      </Page>
    </Document>
  );
}
