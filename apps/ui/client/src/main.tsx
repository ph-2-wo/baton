import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router";
import { queryClient } from "./queries";
import { Message } from "./Screen";
import { SessionPage } from "./SessionPage";
import { text } from "./text";
import "./styles.css";

const router = createBrowserRouter([
  { path: "/sessions/:sessionId", element: <SessionPage /> },
  { path: "*", element: <Message text={text("notice.pageNotFound")} /> },
]);

const root = document.getElementById("root");
if (root === null) {
  throw new Error("#root element not found");
}

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
