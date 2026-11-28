import { test } from "node:test";
import assert from "node:assert/strict";
import {
  sections,
  pages,
  readRoute,
  routeHash,
  sectionFor,
} from "../src/workspaceNavigation.js";
test("all workspace routes are reachable once, and handoffs stay inside the app", () => {
  const routes = sections.flatMap((s) => s.pages);
  assert.equal(new Set(routes).size, routes.length);
  assert.deepEqual([...routes].sort(), Object.keys(pages).sort());
  for (const page of routes) {
    assert.equal(sectionFor(page).pages.includes(page), true);
    assert.equal(readRoute(routeHash(page)).page, page);
    if (pages[page].next) assert.ok(Object.hasOwn(pages, pages[page].next));
  }
});
test("quote handoffs round trip safely and invalid addresses recover to Overview", () => {
  const context = {
    quoteId: "order&special?#=1",
    orderId: "invoice&1",
    customerId: "customer&1",
  };
  assert.deepEqual(readRoute(routeHash("Orders", context)), {
    page: "Orders",
    context,
  });
  for (const hash of [
    "",
    "#page=missing",
    "#page=__proto__",
    "#page=constructor",
    "#page=%",
  ])
    assert.equal(readRoute(hash).page, "Overview");
});

test("workflow handoffs retain the recipe, whole portions and selected production day", () => {
  const context = {
    quoteId: "",
    orderId: "ord&7",
    customerId: "",
    recipeId: "recipe #2",
    portions: 24,
    day: "2028-02-29",
  };
  const hash = routeHash("Quotes", context);
  const route = readRoute(hash);
  assert.deepEqual(route, { page: "Quotes", context });
  assert.equal(routeHash(route.page, route.context), hash);
  assert.deepEqual(
    readRoute("#page=Daily+planner&day=2027-02-29&portions=2.5"),
    {
      page: "Daily planner",
      context: { quoteId: "", orderId: "", customerId: "" },
    },
  );
});
