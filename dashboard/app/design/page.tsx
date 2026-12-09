import { notFound } from "next/navigation";
import { DesignShowcase } from "./showcase";

export default function DesignPage() {
  if (process.env.NODE_ENV !== "development") {
    notFound();
  }
  return <DesignShowcase />;
}
