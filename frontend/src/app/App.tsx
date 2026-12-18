import { createBrowserRouter, RouterProvider } from "react-router-dom";
import { AppProviders } from "../providers/AppProviders";
import { appRoutes } from "./routes";

const browserRouter = createBrowserRouter(appRoutes);

export function App() {
  return (
    <AppProviders>
      <RouterProvider router={browserRouter} />
    </AppProviders>
  );
}
