# Getting started

A guided tour of lazyFGA end to end, from local startup to live authorization decisions.
See the [API reference](./api.md) for the REST surface.

## 1. Bring it up

```bash
pnpm install
cp -n .env.example .env  # ADMIN_TOKEN을 실제 값으로 설정(파일 전체 보간 때문에 의존 서비스만 띄울 때도 필요)
docker compose up -d postgres openfga
cd apps/api
DATABASE_URL=postgres://lazyfga:lazyfga@localhost:5432/lazyfga \
OPENFGA_API_URL=http://localhost:8080 ADMIN_TOKEN=dev-admin-token \
go run ./cmd/lazyfga-api
# in another shell:
pnpm --filter @lazyfga/web dev
```

`GET /healthz` should report `status: ok` once the store is bootstrapped. The Go API listens on
port 8787. The web app sends requests to the same-origin `/api` proxy, supplied by Vite in
development and nginx in the Docker deployment.

## 2. Design a model (pillar 1)

In the studio (<http://localhost:5173>):

- Open **Model studio → Edit model** to add resource and group types, rename resources, or
  connect a child to a parent resource. Drag existing nodes to arrange the graph.
- Double-click a resource or use its **Permissions** shortcut to open the role × permission
  matrix. Add a role before adding a permission, then choose its initial role grant. Tick cells
  to edit grants and enable inheritance where a parent permission is available.
- The **OpenFGA DSL** preview updates live. Use **Copy** or **Export .fga** to keep a portable copy.
  Invalid imports leave the current draft unchanged. DSL outside the visual subset retains its
  original source in read-only mode; it cannot be visually edited or published from this console.
- Valid drafts, node positions, and Playground assertions are recovered from this browser's local
  storage. A local draft is **not** the published model. Storage failures are reported in the UI;
  export work you need to retain before resetting or replacing a draft.

Open **Connection** and enter the API's admin token for publishing, policies, relationships, and
activity. The token is shared across workspaces but stays in memory only; reloads require entering
it again. Use **Clear token** to remove it. **API online** reports public health, not authentication.
A service token can evaluate typed assertions but cannot read administrative policy suggestions or
use the control plane.

## 3. Add a condition (pillar 2)

In **Conditions**, create a condition (e.g. `non_expired`: `current_time < expiry`) using nested
AND/OR groups over time, IP, or request-value rules. Add typed parameters and use **Rename** to
change a parameter name together with its rule references. Review the generated **CEL preview**,
then **Save condition**; **Discard draft** restores the saved definition.

Attach the saved condition to an allowed subject type on a resource role. The DSL then includes
`define <role>: [user with non_expired]` and the `condition` block. Conditional relationships must
also name that condition when granted. lazyFGA compiles CEL; OpenFGA evaluates it using the request
`context`.

## 4. Publish + name a policy (pillar 3)

In **Publish & policies**, review the local draft and confirm publication. The Go compiler and
OpenFGA perform authoritative validation. The page shows the current model version separately
from the draft; **Load published model into draft** explicitly replaces local work.

Create a policy such as `can-read-doc`, choosing resource type `document` and action `read`.
Policy options come from the **published** model, not an unpublished draft. Existing policies can
be edited or deleted here. The equivalent APIs remain `POST /model` and `POST /policies`.

An admin token or a service token minted with `POST /tokens` can then evaluate through AuthZEN:

```bash
curl -s localhost:8787/access/v1/evaluation -H "authorization: Bearer <service-token>" \
  -H 'content-type: application/json' \
  -d '{"subject":{"type":"user","id":"alice"},"action":{"name":"read"},"resource":{"type":"document","id":"report1"}}'
```

## 5. Manage relationships

In **Relationships**, enter the subject, role relation, and resource. For example, grant
`user:alice` the `editor` relation on `document:report1`. A group subject can specify its userset
relation, such as `team:engineering#member`. Supply a condition name only when the published role
permits that conditional assignment.

Use **List for this resource** or **List for this subject** to inspect actual tuples. When listing
by subject, the resource type is an optional filter. Revocation requires confirmation and removes
only the displayed direct tuple, not inherited access. Write controls are locked while a request
is pending; if a write times out, refresh the relationship list before retrying because the outcome
may be unknown.

## 6. Sync identities (pillar 5)

Register an IdP connection + mapping rules (`/idp/connections`, `/idp/connections/:id/rules`).
Point a ZITADEL Action V2 target at `POST /idp/webhook/zitadel` with the connection's signing key,
and bind the relevant events (`user.human.added`, `user.grant.*`) via an Execution. Grants then
flow in as tuples automatically.

## 7. Explain and test decisions

The **Playground** runs assertions against the published model, with optional expected allow/deny
outcomes and JSON-object request context. Malformed context is reported before evaluation. An API
failure is an **Error**, never a deny decision.

Use a case's **Explain** button for its reason, or the separate decision inspector for the
witnessing path and nearest missing links. Explanations highlight supported paths when returning
to Model studio; the server's published decision remains authoritative if the local draft differs.
Changing credentials, assertions, or the local model clears stale results. Successful publication,
policy changes, and relationship writes through this console also invalidate previous decisions.
Changes made by another client require a fresh evaluation.

## 8. Inspect administrative activity

In **Activity**, load model, policy, token, and relationship administration events. Filter by actor
or action, including trailing-prefix wildcards such as `model.*`. **Load more** retrieves the next
50-event page. Changing filters clears the previous results, including when a request is pending.

## 9. The whole thing in one command

```bash
cd apps/api
DATABASE_URL=postgres://lazyfga:lazyfga@localhost:5432/lazyfga \
OPENFGA_API_URL=http://localhost:8080 ADMIN_TOKEN=dev-admin-token \
API_BASE=http://localhost:8787 go run ./cmd/demo run
```

This publishes a model (with a condition), seeds a policy + ZITADEL mapping rule, replays a signed
grant webhook, seeds the structural relationships, and prints an end-to-end `ALLOW` with its reason.
Every control-plane change above is recorded in the **Activity** workspace.
