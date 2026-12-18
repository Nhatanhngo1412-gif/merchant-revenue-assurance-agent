import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ReactNode, useState } from "react";
import { createAppQueryClient } from "../shared/query/queryClient";
import { AgentConfigProvider } from "./AgentConfigProvider";
import { I18nProvider } from "./I18nProvider";
import { SessionProvider } from "./SessionProvider";
import { ThemeProvider } from "./ThemeProvider";

interface AppProvidersProps {
  children: ReactNode;
  queryClient?: QueryClient;
}

export function AppProviders({ children, queryClient }: AppProvidersProps) {
  const [defaultClient] = useState(() => createAppQueryClient());
  const activeClient = queryClient ?? defaultClient;

  return (
    <QueryClientProvider client={activeClient}>
      <ThemeProvider>
        <I18nProvider>
          <SessionProvider>
            <AgentConfigProvider>{children}</AgentConfigProvider>
          </SessionProvider>
        </I18nProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
