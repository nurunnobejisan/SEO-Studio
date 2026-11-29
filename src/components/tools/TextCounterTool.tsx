"use client";

import * as React from "react";
import { RotateCcw } from "lucide-react";
import { InlineAlert, KpiTile, PageHeader, PanelCard } from "@/components/data/index";
import { useWorkspace } from "@/components/shell/WorkspaceContext";
import {
  Badge,
  Button,
  Input,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
} from "@/components/ui/index";
import { analyzeTextContent, READING_SPEED_WPM } from "@/core/tools/text-counter";
import { ToolOutputActions } from "./ToolActions";

const SAMPLE_PROSE = `Welcome to our downtown hotel in Portland, Oregon. Guests enjoy walkable access to Pioneer Courthouse Square, local coffee roasters, and riverside parks.

Whether you are planning an executive retreat or a weekend getaway, our spacious suites provide quiet workspaces and curated local hospitality.`;

export function TextCounterTool() {
  const { activeProperty } = useWorkspace();

  const [rawInput, setRawInput] = React.useState("");
  const [isHtml, setIsHtml] = React.useState(false);
  const [filterStopwords, setFilterStopwords] = React.useState(true);
  const [targetKeyword, setTargetKeyword] = React.useState("");
  const [kwTouched, setKwTouched] = React.useState(false);

  React.useEffect(() => {
    if (!kwTouched && activeProperty.name.trim()) {
      setTargetKeyword(activeProperty.name.trim());
    }
  }, [activeProperty.name, kwTouched]);

  const analysis = React.useMemo(
    () =>
      analyzeTextContent(rawInput, {
        isHtml,
        filterStopwords,
        targetKeyword,
      }),
    [rawInput, isHtml, filterStopwords, targetKeyword]
  );

  const exportReport = React.useMemo(() => {
    return JSON.stringify(
      {
        words: analysis.words,
        charsWithSpaces: analysis.charsWithSpaces,
        charsWithoutSpaces: analysis.charsWithoutSpaces,
        sentences: analysis.sentences,
        paragraphs: analysis.paragraphs,
        readingTimeLabel: analysis.readingTimeLabel,
        avgSentenceLength: analysis.avgSentenceLength,
        targetKeywordAnalysis: analysis.targetKeywordAnalysis,
        topUnigrams: analysis.unigrams.slice(0, 15),
        topBigrams: analysis.bigrams.slice(0, 15),
        topTrigrams: analysis.trigrams.slice(0, 15),
      },
      null,
      2
    );
  }, [analysis]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Text & Keyword Counter"
        description="Unicode-safe word, sentence, reading time, and 1-3 gram density analysis for plain text or pasted HTML."
        breadcrumbs={[
          { label: "Dashboard", href: "/" },
          { label: "Free Tools" },
          { label: "Text / Keyword Counter" },
        ]}
        meta={<Badge variant="brand">Deterministic · Free</Badge>}
        primaryAction={
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setIsHtml(false);
                setRawInput(SAMPLE_PROSE);
              }}
            >
              Load sample
            </Button>
            {rawInput && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setRawInput("")}
                icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                Clear
              </Button>
            )}
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <KpiTile label="Words" value={analysis.words} />
        <KpiTile
          label="Characters"
          value={analysis.charsWithSpaces}
          caption={`${analysis.charsWithoutSpaces.toLocaleString()} no spaces`}
        />
        <KpiTile label="Sentences" value={analysis.sentences} />
        <KpiTile label="Paragraphs" value={analysis.paragraphs} />
        <KpiTile
          label="Reading Time"
          value={analysis.readingTimeLabel}
          caption={`${READING_SPEED_WPM} wpm`}
        />
        <KpiTile
          label="Avg Sentence"
          value={analysis.avgSentenceLength}
          suffix=" wds"
        />
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Left: Input + Target Keyword */}
        <div className="space-y-5 xl:col-span-6">
          <PanelCard
            title="Source Content"
            subtitle="Supports English, Bengali (বাংলা), and mixed scripts via Intl.Segmenter."
            actions={
              <ToolOutputActions
                content={exportReport}
                filename="text-keyword-analysis.json"
                mimeType="application/json"
                copyLabel="Copy report"
                downloadLabel="Download JSON"
                disabled={analysis.words === 0}
              />
            }
          >
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-sm border border-border bg-surface-2/50 px-3 py-2">
                <Switch
                  label="Strip HTML tags & scripts"
                  helperText="Enable when pasting raw HTML markup"
                  checked={isHtml}
                  onCheckedChange={setIsHtml}
                />
              </div>

              <Textarea
                label={isHtml ? "Paste Raw HTML" : "Paste Plain Text"}
                rows={12}
                placeholder={
                  isHtml
                    ? "<article><h1>Hotel Guide</h1><p>Paste HTML here...</p></article>"
                    : "Paste your page copy, blog draft, or multilingual content here..."
                }
                value={rawInput}
                onChange={(e) => setRawInput(e.target.value)}
              />
            </div>
          </PanelCard>

          <PanelCard
            title="Target Keyword Check"
            subtitle="Checks count, % of words, first-occurrence position, and first-100-words placement."
          >
            <div className="space-y-4">
              <div className="flex flex-wrap items-end gap-2">
                <div className="min-w-0 flex-1">
                  <Input
                    label="Target Keyword or Phrase"
                    placeholder="e.g. downtown portland hotel"
                    value={targetKeyword}
                    onChange={(e) => {
                      setKwTouched(true);
                      setTargetKeyword(e.target.value);
                    }}
                  />
                </div>
                {activeProperty.name.trim() && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setKwTouched(false);
                      setTargetKeyword(activeProperty.name.trim());
                    }}
                  >
                    Use property name
                  </Button>
                )}
              </div>

              {analysis.targetKeywordAnalysis && (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-sm border border-border bg-surface-2/50 p-2.5">
                      <p className="text-caption text-text-muted">Occurrences</p>
                      <p className="nums text-heading text-text">
                        {analysis.targetKeywordAnalysis.count}
                      </p>
                    </div>
                    <div className="rounded-sm border border-border bg-surface-2/50 p-2.5">
                      <p className="text-caption text-text-muted">Density</p>
                      <p className="nums text-heading text-text">
                        {analysis.targetKeywordAnalysis.densityPct}%
                      </p>
                    </div>
                    <div className="rounded-sm border border-border bg-surface-2/50 p-2.5">
                      <p className="text-caption text-text-muted">First Position</p>
                      <p className="nums text-heading text-text">
                        {analysis.targetKeywordAnalysis.firstOccurrenceWord
                          ? `Word #${analysis.targetKeywordAnalysis.firstOccurrenceWord}`
                          : "—"}
                      </p>
                    </div>
                    <div className="rounded-sm border border-border bg-surface-2/50 p-2.5">
                      <p className="text-caption text-text-muted">In First 100 Words</p>
                      <div className="mt-1">
                        <Badge
                          variant={
                            analysis.targetKeywordAnalysis.inFirst100Words
                              ? "success"
                              : "neutral"
                          }
                        >
                          {analysis.targetKeywordAnalysis.inFirst100Words ? "Yes" : "No"}
                        </Badge>
                      </div>
                    </div>
                  </div>

                  {analysis.targetKeywordAnalysis.stuffingWarning && (
                    <InlineAlert
                      variant="warning"
                      title="Possible keyword stuffing (> 3% density)"
                      description={`"${analysis.targetKeywordAnalysis.query}" appears at ${analysis.targetKeywordAnalysis.densityPct}% density. Consider using natural semantic variants.`}
                    />
                  )}
                </div>
              )}
            </div>
          </PanelCard>
        </div>

        {/* Right: N-grams + Longest Sentences */}
        <div className="space-y-5 xl:col-span-6">
          <PanelCard
            title="Keyword Density (1–3 Grams)"
            subtitle="Percentage calculated against total tokenized words."
            actions={
              <Switch
                label="Filter English stopwords"
                checked={filterStopwords}
                onCheckedChange={setFilterStopwords}
              />
            }
          >
            <Tabs defaultValue="1-gram">
              <TabsList>
                <TabsTrigger value="1-gram">1-Word ({analysis.unigrams.length})</TabsTrigger>
                <TabsTrigger value="2-gram">2-Word ({analysis.bigrams.length})</TabsTrigger>
                <TabsTrigger value="3-gram">3-Word ({analysis.trigrams.length})</TabsTrigger>
              </TabsList>

              {(
                [
                  { key: "1-gram", rows: analysis.unigrams },
                  { key: "2-gram", rows: analysis.bigrams },
                  { key: "3-gram", rows: analysis.trigrams },
                ] as const
              ).map(({ key, rows }) => (
                <TabsContent key={key} value={key}>
                  {rows.length === 0 ? (
                    <p className="py-6 text-center text-body text-text-muted">
                      Enter text to compute {key} keyword density.
                    </p>
                  ) : (
                    <div className="max-h-80 overflow-auto rounded-sm border border-border">
                      <table className="w-full text-left text-table">
                        <thead className="sticky top-0 border-b border-border bg-surface-2 text-caption text-text-muted">
                          <tr>
                            <th className="px-3 py-2 font-medium">Phrase</th>
                            <th className="px-3 py-2 text-right font-medium">Count</th>
                            <th className="px-3 py-2 text-right font-medium">% of words</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {rows.map((row) => (
                            <tr key={row.phrase} className="hover:bg-surface-2/50">
                              <td className="px-3 py-2 font-medium text-text">{row.phrase}</td>
                              <td className="nums px-3 py-2 text-right text-text">{row.count}</td>
                              <td className="nums px-3 py-2 text-right text-text-muted">
                                {row.densityPct}%
                                {row.densityPct > 3 && (
                                  <Badge variant="warning" className="ml-2">
                                    &gt;3%
                                  </Badge>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </TabsContent>
              ))}
            </Tabs>
          </PanelCard>

          <PanelCard
            title="Longest Sentences"
            subtitle="Highlight overly dense sentences for readability editing."
          >
            {analysis.longestSentences.length === 0 ? (
              <p className="py-4 text-body text-text-muted">
                No sentences analyzed yet.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {analysis.longestSentences.map((s, idx) => (
                  <li
                    key={idx}
                    className="rounded-sm border border-border bg-surface-2/40 p-3 text-body"
                  >
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <span className="text-caption font-medium text-text-muted">
                        #{idx + 1} longest
                      </span>
                      <Badge variant={s.wordCount > 28 ? "warning" : "neutral"}>
                        {s.wordCount} words
                      </Badge>
                    </div>
                    <p className="text-body text-text">{s.text}</p>
                  </li>
                ))}
              </ul>
            )}
          </PanelCard>
        </div>
      </div>
    </div>
  );
}
