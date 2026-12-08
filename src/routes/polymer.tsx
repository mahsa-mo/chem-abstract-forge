import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { AppHeader } from "@/components/AppHeader";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";
import { buildRouteSeo } from "@/lib/seo";
import { POLYMERS, analyzeRepeatUnit, drawRepeatUnit } from "@/lib/polymer";
import { findPolymersByName } from "@/lib/polymer/polymer-name";

export const Route = createFileRoute("/polymer")({
  head: () =>
    buildRouteSeo({
      title: "Polymer Repeat Unit Drawer — ChemStudio",
      description:
        "Draw a polymer repeat unit between square brackets with the subscript n, from a SMILES string with two * attachment points.",
      path: "/polymer",
      ogTitle: "Polymer Repeat Unit Drawer — ChemStudio",
      ogDescription: "Draw polymer repeat units with brackets and n from a SMILES string.",
      includeHreflang: true,
    }),
  component: PolymerPage,
});

function PolymerPage() {
  const { l, dir } = useI18n();
  const [unit, setUnit] = useState("*CC(c1ccccc1)*");
  const [sub, setSub] = useState("n");
  const [name, setName] = useState("");
  const found = useMemo(() => findPolymersByName(name), [name]);

  const drawing = useMemo(
    () => drawRepeatUnit(unit, { subscript: sub.trim() || "n" }),
    [unit, sub],
  );
  const info = useMemo(() => analyzeRepeatUnit(unit), [unit]);

  return (
    <div className="min-h-screen bg-background" dir={dir}>
      <AppHeader />
      <main className="mx-auto max-w-3xl space-y-6 px-4 py-8">
        <h1 className="text-2xl font-bold">
          {l("رسم واحد تکرارشونده‌ی پلیمر", "Polymer repeat unit")}
        </h1>

        <div className="space-y-2">
          <Label htmlFor="polymer-name">
            {l("نام پلیمر یا مونومر", "Polymer or monomer name")}
          </Label>
          <Input
            id="polymer-name"
            dir="ltr"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="polystyrene, PVC, vinyl chloride"
          />
          {name.trim() !== "" && (
            <div className="flex flex-wrap gap-2 pt-1">
              {found.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {l("در فهرست پلیمرهای مرجع پیدا نشد", "Not found in the reference polymers")}
                </p>
              ) : (
                found.map((p) => (
                  <Button
                    key={p.id}
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setUnit(p.repeatUnit);
                      setName("");
                    }}
                  >
                    {p.name}
                  </Button>
                ))
              )}
            </div>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="polymer-smiles">
            {l("واحد تکرارشونده (دو * برای اتصال)", "Repeat unit (two * attachment points)")}
          </Label>
          <Input
            id="polymer-smiles"
            dir="ltr"
            value={unit}
            onChange={(e) => setUnit(e.target.value)}
            placeholder="*CC(c1ccccc1)*"
          />
          <div className="flex flex-wrap gap-2 pt-1">
            {POLYMERS.map((p) => (
              <Button
                key={p.id}
                type="button"
                size="sm"
                variant={p.repeatUnit === unit ? "default" : "outline"}
                onClick={() => setUnit(p.repeatUnit)}
              >
                {p.abbreviation}
              </Button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="polymer-sub">{l("زیرنویس", "Subscript")}</Label>
          <Input
            id="polymer-sub"
            dir="ltr"
            className="w-28"
            value={sub}
            maxLength={12}
            onChange={(e) => setSub(e.target.value)}
          />
        </div>

        <div className="rounded-xl border border-border bg-card p-4">
          {drawing.ok ? (
            <div
              dir="ltr"
              className="flex justify-center overflow-x-auto bg-white p-2 [&>svg]:h-auto [&>svg]:max-w-full"
              dangerouslySetInnerHTML={{ __html: drawing.svg }}
            />
          ) : (
            <p className="text-sm text-destructive">{drawing.error}</p>
          )}
        </div>

        {info.ok && (
          <p dir="ltr" className="text-sm text-muted-foreground">
            {info.formula} · {info.mw.toFixed(2)} g/mol
          </p>
        )}
      </main>
    </div>
  );
}
