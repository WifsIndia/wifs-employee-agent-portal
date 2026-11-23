import { queryOptions } from "@tanstack/react-query";
import { getBusiness } from "./business.functions";
export const businessQuery = () => queryOptions({ queryKey: ["business-activity"], queryFn: () => getBusiness(), staleTime: 0 });
export type BusinessData = Awaited<ReturnType<typeof getBusiness>>;