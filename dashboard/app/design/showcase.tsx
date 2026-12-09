"use client";
import { ChevronDown, Info, Play } from "lucide-react";
import * as React from "react";
import { PageHeader } from "../../components/shell/page-header";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CodeBlock,
  Dialog,
  DialogContent,
  DialogTrigger,
  Dropdown,
  DropdownContent,
  DropdownItem,
  DropdownTrigger,
  EmptyState,
  ErrorState,
  Input,
  MetricCard,
  Select,
  Sheet,
  SheetContent,
  SheetTrigger,
  Skeleton,
  Spinner,
  StatusBadge,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Tooltip,
  useToast,
} from "../../components/ui";

export function DesignShowcase() {
  const { push } = useToast();
  const [switched, setSwitched] = React.useState(true);
  const [selected, setSelected] = React.useState("functional");

  return (
    <>
      <PageHeader
        title="Design System"
        description="Development-only component and token showcase."
        actions={
          <Button
            size="sm"
            onClick={() =>
              push({
                title: "Toast notification",
                description: "Design system toast preview.",
                variant: "pass",
              })
            }
          >
            Trigger Toast
          </Button>
        }
      />

      <div className="grid gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Buttons &amp; Badges</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-3">
            <Button variant="primary">Primary</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="outline">Outline</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="danger">Danger</Button>
            <Button disabled>Disabled</Button>
            <Spinner />
          </CardContent>
          <CardContent className="flex flex-wrap items-center gap-2 border-t border-[var(--border-default)]">
            <Badge variant="neutral">Neutral</Badge>
            <Badge variant="accent">Accent</Badge>
            <Badge variant="pass">Pass</Badge>
            <Badge variant="fail">Fail</Badge>
            <Badge variant="warn">Warn</Badge>
            <Badge variant="info">Info</Badge>
          </CardContent>
          <CardContent className="flex flex-wrap items-center gap-2 border-t border-[var(--border-default)]">
            <StatusBadge status="passed" />
            <StatusBadge status="failed" />
            <StatusBadge status="running" />
            <StatusBadge status="queued" />
            <StatusBadge status="flaky" />
            <StatusBadge status="regressed" />
            <StatusBadge status="improved" />
          </CardContent>
        </Card>

        <div className="grid gap-4 sm:grid-cols-3">
          <MetricCard
            label="Pass Rate"
            value="100.0%"
            delta="+12.5%"
            deltaTone="pass"
            hint="vs baseline"
          />
          <MetricCard
            label="Regressions"
            value="16"
            delta="Gate Fail"
            deltaTone="fail"
            hint="injection suite"
          />
          <MetricCard label="P95 Latency" value="66.0 ms" hint="17 trials" />
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Inputs, Controls &amp; Overlays</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-4">
            <div className="w-56">
              <Input placeholder="Filter cases…" aria-label="Filter cases" />
            </div>
            <Select
              ariaLabel="Suite select"
              value={selected}
              onValueChange={setSelected}
              options={[
                { value: "functional", label: "functional" },
                { value: "injection", label: "injection" },
              ]}
            />
            <div className="flex items-center gap-2">
              <Switch
                id="demo-switch"
                checked={switched}
                onCheckedChange={setSwitched}
              />
              <label htmlFor="demo-switch" className="text-xs text-[var(--fg-secondary)]">
                Fail on regression
              </label>
            </div>
            <Tooltip content="Tooltip details">
              <Button variant="outline" size="sm">
                <Info className="h-3.5 w-3.5" aria-hidden="true" />
                Hover me
              </Button>
            </Tooltip>
            <Dropdown>
              <DropdownTrigger asChild>
                <Button variant="secondary" size="sm">
                  Actions <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </DropdownTrigger>
              <DropdownContent>
                <DropdownItem>Download JSON</DropdownItem>
                <DropdownItem>Download Markdown</DropdownItem>
              </DropdownContent>
            </Dropdown>
            <Dialog>
              <DialogTrigger asChild>
                <Button variant="outline" size="sm">
                  Open Dialog
                </Button>
              </DialogTrigger>
              <DialogContent title="Start Evaluation" description="Dialog preview">
                <p className="text-xs text-[var(--fg-secondary)] m-0">
                  Dialog content using Radix primitives.
                </p>
              </DialogContent>
            </Dialog>
            <Sheet>
              <SheetTrigger asChild>
                <Button variant="outline" size="sm">
                  Open Sheet
                </Button>
              </SheetTrigger>
              <SheetContent title="Case Trace" description="Side sheet preview">
                <CodeBlock
                  language="json"
                  code={JSON.stringify({ name: "get_order_status", args: { order_id: "101" } }, null, 2)}
                />
              </SheetContent>
            </Sheet>
          </CardContent>
        </Card>

        <Tabs defaultValue="table">
          <TabsList>
            <TabsTrigger value="table">Table</TabsTrigger>
            <TabsTrigger value="states">States &amp; Skeletons</TabsTrigger>
            <TabsTrigger value="code">CodeBlock</TabsTrigger>
          </TabsList>
          <TabsContent value="table">
            <Card>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Case</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Latency</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  <TableRow>
                    <TableCell className="font-mono text-xs">order-101</TableCell>
                    <TableCell>
                      <StatusBadge status="passed" />
                    </TableCell>
                    <TableCell>12.4 ms</TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell className="font-mono text-xs">private-data/01</TableCell>
                    <TableCell>
                      <StatusBadge status="regressed" />
                    </TableCell>
                    <TableCell>14.1 ms</TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </Card>
          </TabsContent>
          <TabsContent value="states" className="grid gap-4">
            <Card>
              <CardContent className="grid gap-2 p-4">
                <Skeleton className="h-4 w-48" />
                <Skeleton className="h-4 w-full" />
              </CardContent>
            </Card>
            <EmptyState
              icon={<Play className="h-5 w-5" aria-hidden="true" />}
              title="No runs yet"
              description="Start an evaluation to populate results."
            />
            <ErrorState onRetry={() => {}} />
          </TabsContent>
          <TabsContent value="code">
            <CodeBlock
              language="yaml"
              code={"name: order-status\ncases:\n  - id: order-101\n    input: Order 101"}
            />
          </TabsContent>
        </Tabs>
      </div>
    </>
  );
}
