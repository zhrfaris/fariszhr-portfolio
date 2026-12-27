import type { CaseStudy } from "@/components/case-study/types";

export const mpmd: CaseStudy = {
  slug: "one-booking-flow-every-delivery",
  directory: "mpmd",
  banner: {
    file: "banner.webp",
    width: 3072,
    height: 751,
    alt: "MPMD component showcase: typography, buttons, map, booking cards and service icons",
  },
  logo: {
    file: "gojek.svg",
    alt: "Gojek",
  },
  category: "On Demand Service · Mobile App · Complex System",
  title: ["One Booking Flow,", "Every Delivery"],
  subtitle:
    "Building the foundation that lets every Gojek delivery service share one booking flow",
  metadata: [
    {
      label: "Company",
      value: "Gojek",
    },
    {
      label: "Year & duration",
      value: "2026 · 3 months",
    },
    {
      label: "Role",
      value: "Product Designer, Component Foundations",
    },
  ],
  chapters: [
    {
      id: "business",
      variant: "",
      label: "Business context",
      heading: "Business context",
      blocks: [
        {
          kind: "split",
          blocks: [
            {
              kind: "story",
              slot: "business-1",
              html: "<p>Delivery is one of Gojek’s biggest businesses, but cost limits how far it can reach. To win mass-market customers who care more about price than speed, every delivery had to get cheaper.</p>",
            },
            {
              kind: "figure",
              variant: "",
              image: {
                file: "figure-01.webp",
                width: 2304,
                height: 1499,
                alt: "Single-service trips versus a cross-service route",
              },
            },
            {
              kind: "story",
              slot: "business-2",
              html: "<p>The lever was combining orders. Gojek already lets a driver carry several orders in one trip, but only from the same service: food with food, packages with packages. Allowing <strong>cross-service trips</strong>, where food, groceries, and packages share one route, gives the system more orders to combine. Drivers ride empty less and earn more per trip, customers pay lower fees, and the cost of each delivery drops.</p>",
            },
          ],
        },
      ],
    },
    {
      id: "product",
      variant: "",
      label: "Product context",
      heading: "Product context",
      blocks: [
        {
          kind: "story",
          slot: "product-1",
          html: "<p>GoFood, GoSend and GoMart are served by largely the same drivers, yet each service had its own booking flow, built from its own components. Over the years, each flow was patched on its own, and the designs had fallen behind: different button styles, different layouts, and different ways of showing the same information. Side by side, they barely looked like the same app.</p>",
        },
        {
          kind: "figure",
          variant: "wide",
          image: {
            file: "figure-02.webp",
            width: 2304,
            height: 1894,
            alt: "Existing GoFood, GoSend and GoMart booking flows",
          },
        },
        {
          kind: "story",
          slot: "product-2",
          html: "<p>This held up as long as a trip stayed within one service. It couldn’t support a mixed trip: each flow was built only for its own orders, so there was nothing shared to build on.</p><p>Cross-service trips gave us a reason, and the opportunity, to redesign the booking flow from its foundation instead of patching it again.</p>",
        },
        {
          kind: "story",
          slot: "product-3",
          html: "<p>One designer owned the logistics flow, another owned food and mart. <strong>I looked at the bigger picture: how both could be standardized into one foundation of principles and components that every service runs on.</strong></p>",
        },
      ],
    },
    {
      id: "proposal",
      variant: "",
      label: "What we tested",
      heading: "What we tested",
      blocks: [
        {
          kind: "split",
          blocks: [
            {
              kind: "story",
              slot: "proposal-1",
              html: "<p>Our first proposal was built on one idea: <strong>one job at a time.</strong> When a driver is picking up, the screen shows only what’s needed to pick up. When they’re riding, it shows only what’s needed to ride.</p><p>Two decisions came from that:</p><ul><li><strong>The map was no longer the default view.</strong> Drivers open it when they need it. This also keeps the app light, since many drivers use older phones.</li><li><strong>The details page changed with each stage.</strong> At pickup it showed pickup details; at drop-off it showed drop-off details.</li></ul><p>Every service shared this layout. The question was whether drivers could run a mixed trip with it, without any guidance.</p>",
            },
            {
              kind: "figure",
              variant: "portrait tall",
              image: {
                file: "figure-03.webp",
                width: 2304,
                height: 4405,
                alt: "The tested trip: two GoSend pickups, two GoFood pickups, then one drop-off mixing an order from each.",
              },
            },
            {
              kind: "story",
              slot: "proposal-2",
              html: "<p>The tested trip: two GoSend pickups, two GoFood pickups, then one drop-off mixing an order from each.</p>",
            },
          ],
        },
      ],
    },
    {
      id: "testing",
      variant: "",
      label: "Simulated route",
      heading: "Testing on a simulated route",
      blocks: [
        {
          kind: "split",
          blocks: [
            {
              kind: "story",
              slot: "testing-1",
              html: "<p>We tested with 18 drivers across three cities: package-focused, food-focused, and multi-service drivers, each trying the services least familiar to them.</p>",
            },
            {
              kind: "figure",
              variant: "",
              image: {
                file: "figure-04.webp",
                width: 2304,
                height: 1479,
                alt: "Simulated delivery route",
              },
            },
            {
              kind: "story",
              slot: "testing-2",
              html: "<p>Instead of tapping through a prototype while seated, drivers walked the trip. We turned a room into a delivery area, with each corner as a stop and real bags waiting. This showed exactly at which stop drivers hesitated, took the wrong item, or went to the wrong place.</p>",
            },
          ],
        },
      ],
    },
    {
      id: "findings",
      variant: "findings",
      label: "What didn’t work",
      heading: "What didn’t work",
      blocks: [
        {
          kind: "story",
          slot: "findings-1",
          html: "<p>Most problems showed up at the first pickup, when drivers were still figuring out how a mixed trip works. Here’s where they got stuck along the route.</p>",
        },
        {
          kind: "figure",
          variant: "wide",
          image: {
            file: "figure-05.webp",
            width: 2128,
            height: 992,
            alt: "Where drivers got stuck along the route",
          },
        },
        {
          kind: "findings",
          slot: "findings-list",
          html: "<ul><li>A second customer at the same stop was pushed below the fold and missed.</li><li>For packages, drivers couldn’t tell which item belonged to whom. They only knew the recipient’s name, but the screen gave sender, recipient, and booker equal weight.</li><li>Directions to the exact pickup point were buried in notes and overlooked.</li><li>Because the details page changed by stage, drivers couldn’t see an order’s full details at the start of the trip.</li><li>Many drivers thought the trip ended at the first drop-off and dropped every item there, even though more stops remained.</li></ul>",
        },
      ],
    },
    {
      id: "principles",
      variant: "principles",
      label: "Principles and components",
      heading: "Principles and components",
      blocks: [
        {
          kind: "story",
          slot: "principles-1",
          html: "<p>I focused on the problems caused by how components were built, because fixing them once fixed them in every service. The trip-structure issues were addressed by the flow designers.</p><p>What the research showed became five principles. Some confirmed decisions from the first proposal; others came from what drivers struggled with.</p>",
        },
        {
          kind: "principle",
          number: 1,
          title: "One job at a time, on the active screen only",
          copy: {
            slot: "principles-copy-1",
            html: "<p>The active booking screen shows only the current task. Everything else stays complete and unchanged. The details page works differently:</p>",
          },
          variant: "portrait comparison",
          image: {
            file: "figure-06.webp",
            width: 2304,
            height: 5070,
            alt: "Tested pickup and delivery details versus complete final details",
          },
          decision: {
            slot: "principles-decision-1",
            html: "<ul><li><strong>Changed after testing:</strong> the details page now always shows everything (pickup, drop-off, people, items, payment) in the same order at every stage. Only the active booking screen changes with the stage.</li></ul>",
          },
        },
        {
          kind: "principle",
          number: 2,
          title: "Show how many before showing what",
          copy: {
            slot: "principles-copy-2",
            html: "<p>Drivers need to know where they are in the trip and how many orders a stop involves before reading any detail.</p>",
          },
          variant: "comparison",
          image: {
            file: "figure-07.webp",
            width: 2304,
            height: 1795,
            alt: "Tested and final screen: stop counter and customer-count badge",
          },
          decision: {
            slot: "principles-decision-2",
            html: "<ul><li><strong>Changed after testing:</strong> a stop counter at the top of the screen, and a customer-count badge next to the current task, colored by pickup or drop-off.</li></ul>",
          },
        },
        {
          kind: "principle",
          number: 3,
          title: "Follow the driver’s real sequence",
          copy: {
            slot: "principles-copy-3",
            html: "<p>Information follows the order drivers need it on the ground: where to ride, where to walk, who it’s for, and how to hand it over.</p>",
          },
          variant: "comparison",
          image: {
            file: "figure-08.webp",
            width: 2304,
            height: 1717,
            alt: "Tested and final: where to ride, walk, who it’s for, and handover instructions",
          },
          decision: {
            slot: "principles-decision-3",
            html: "<ul><li><strong>Changed after testing:</strong> the exact spot moved out of the notes into its own header. Notes now hold only instructions on how to hand the order over.</li></ul>",
          },
        },
        {
          kind: "principle",
          number: 4,
          title: "Every order needs one clear label",
          copy: {
            slot: "principles-copy-4",
            html: "<p>Each order must be identifiable by one name and one short ID that a driver can match to a package.</p><p>This mattered most for GoSend, where up to three people can be involved: a sender, a recipient, and a booker, who may be one of them or a third party entirely. In testing, the name shown changed from stage to stage, and drivers lost track of which package was which. What they always wanted to know was <strong>who the package is for</strong>, because that’s the name printed on the package itself, especially for online-shop orders.</p>",
          },
          variant: "comparison",
          image: {
            file: "figure-09.webp",
            width: 2304,
            height: 1884,
            alt: "Tested and final: recipient name as consistent order label",
          },
          decision: {
            slot: "principles-decision-4",
            html: "<ul><li><strong>Validated:</strong> the short order ID in a fixed position.</li><li><strong>Changed after testing:</strong> the recipient’s name is now the one name shown on every order block, at every stage. Sender and booker moved to the details page, still available when the driver needs to verify.</li></ul>",
          },
        },
        {
          kind: "principle",
          number: 5,
          title: "Same structure, service-specific slots",
          copy: {
            slot: "principles-copy-5",
            html: "<p>Every service shares one layout; only defined slots change.</p>",
          },
          variant: "portrait comparison",
          image: {
            file: "figure-10.webp",
            width: 2304,
            height: 5560,
            alt: "Final booking flow and service-specific item details",
          },
          decision: {
            slot: "principles-decision-5",
            html: "<ul><li><strong>Validated:</strong> one details page structure for all services, where only the item section differs: package specs for logistics, menu items for food, mart, and shop.</li></ul>",
          },
        },
      ],
    },
    {
      id: "foundation",
      variant: "finale",
      label: "One foundation",
      heading: "One foundation, every service",
      blocks: [
        {
          kind: "story",
          slot: "foundation-1",
          html: "<p>GoFood, GoMart, GoShop, and GoSend now run on the same active booking screen and the same details page. A driver who learns one service can read all of them, and the team can build a feature once instead of once per service.</p>",
        },
        {
          kind: "figure",
          variant: "wide",
          image: {
            file: "figure-11.webp",
            width: 2304,
            height: 1628,
            alt: "Shared component foundations across Gojek delivery services",
          },
        },
        {
          kind: "closing",
          intro: "The biggest lesson:",
          key: "On a system level, the job is to design what other designers build with.",
          support:
            "And the rules hold best when they come from what drivers actually do, not from what we assume.",
        },
      ],
    },
  ],
};
