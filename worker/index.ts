import handler from "vinext/server/fetch-handler";
import { runWithConnectorBinding } from "../lib/connector-context";
import type { ConnectorBinding } from "../lib/connector-contract.mjs";
import { hardenResponse } from "../lib/security";

const worker = {
  fetch(request: Request, env: Cloudflare.Env, ctx: ExecutionContext<{ CONNECTORS?: ConnectorBinding }>) {
    let binding = ctx.props?.CONNECTORS;
    // Local preview emulates the same request-scoped capability. This branch and
    // the auxiliary service binding are absent from production builds.
    if (import.meta.env.DEV && !binding && env.CONNECTORS) {
      const preview = env.CONNECTORS;
      const expiresAt = Date.now() + 60_000;
      binding = {
        async getContext() {
          if (Date.now() >= expiresAt) return { status: "request_context_expired" };
          return preview.getContext?.() ?? { status: "binding_unavailable" };
        },
        async invoke(connectorId, actionName, args) {
          if (Date.now() >= expiresAt) {
            return { status: "request_context_expired", message: "This request has expired. Please try again." };
          }
          return preview.invoke(connectorId, actionName, args);
        },
      };
    }
    return runWithConnectorBinding(binding, async () => {
      const path=new URL(request.url).pathname;
      const assets=(env as Cloudflare.Env & {ASSETS?:Fetcher}).ASSETS;
      // Apply the response policy when the host routes assets through the Worker.
      // Some managed hosts serve them first and do not forward custom headers.
      const staticPath=/^\/(?:assets|fonts|vendor)\//.test(path)||/^\/(?:store|theme|switch-builder|switch-builder-model|scene|admin|manager|manager-auth|website-editor|atelier)\.(?:css|js)$/.test(path)||/^\/(?:favicon|fan-poster|table-poster)\.svg$/.test(path)||/^\/catalogues\/(?:gmagic-oct-2026|gm-fans-aug-2026-(?:signature|ceiling|ventilation|pedestal-wall-table|personal-industrial|appliances|reference))\.pdf$/.test(path)||path==='/robots.txt';
      if(assets&&staticPath&&['GET','HEAD'].includes(request.method))return hardenResponse(request,await assets.fetch(request));
      return hardenResponse(request,await handler.fetch(request, env, ctx));
    });
  },
};

export default worker;
