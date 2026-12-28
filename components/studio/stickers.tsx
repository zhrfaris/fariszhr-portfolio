// Both copies need distinct SVG IDs so the peel masks stay local to each sticker.
export function Stickers({ repeat = false }: { repeat?: boolean }) {
  const suffix = repeat ? "-repeat" : "";
  return (
    <div
      className={
        repeat
          ? "experience-sticker-set experience-sticker-copy"
          : "experience-sticker-set"
      }
      aria-hidden={repeat || undefined}
    >
      <span className="experience-sticker experience-sticker--gojek">
        <svg
          className="experience-sticker-art"
          role="img"
          aria-label="Gojek"
          xmlns="http://www.w3.org/2000/svg"
          viewBox="-7 -7 167 58"
          style={{ width: "109.150%", margin: "-4.575%" }}
        >
          <defs>
            <clipPath id={`sticker-gojek-body${suffix}`}>
              <polygon points="-100,119.7 119.7,-100 500,-100 500,500 -100,500" />
            </clipPath>
            <clipPath id={`sticker-gojek-cap${suffix}`}>
              <polygon points="-100,-100 119.7,-100 -100,119.7" />
            </clipPath>
            <mask
              id={`sticker-gojek-fold${suffix}`}
              style={{ maskType: "alpha" }}
              maskUnits="userSpaceOnUse"
              x="-40"
              y="-40"
              width="233"
              height="124"
            >
              <g transform="matrix(0 -1 -1 0 19.7 19.7)">
                <g clipPath={`url(#sticker-gojek-cap${suffix})`}>
                  <image
                    x="-7"
                    y="-7"
                    width="167"
                    height="58"
                    href="/studio-assets/gojek-sticker.png"
                  />
                </g>
              </g>
            </mask>
            <linearGradient
              id={`sticker-gojek-peel${suffix}`}
              gradientUnits="userSpaceOnUse"
              x1="9.85"
              y1="9.85"
              x2="18.85"
              y2="18.85"
            >
              <stop offset="0" stopColor="#bfc4bc" />
              <stop offset=".36" stopColor="#e4e6df" />
              <stop offset=".70" stopColor="#fffcf4" />
              <stop offset="1" stopColor="#f5f4ef" />
            </linearGradient>
            <filter
              id={`sticker-gojek-shadow${suffix}`}
              x="-30%"
              y="-40%"
              width="160%"
              height="180%"
              colorInterpolationFilters="sRGB"
            >
              <feDropShadow
                dx="0.9"
                dy="1.5"
                stdDeviation="1.05"
                floodColor="#1c2822"
                floodOpacity=".34"
              />
            </filter>
          </defs>
          <g
            className="sticker-folded-body"
            clipPath={`url(#sticker-gojek-body${suffix})`}
          >
            <image
              x="-7"
              y="-7"
              width="167"
              height="58"
              href="/studio-assets/gojek-sticker.png"
            />
            <image
              x="0"
              y="0"
              width="153"
              height="44"
              href="/studio-assets/gojek-sticker.svg"
            />
          </g>
          <g
            className="sticker-folded-flap"
            filter={`url(#sticker-gojek-shadow${suffix})`}
          >
            <rect
              x="-10"
              y="-10"
              width="173"
              height="64"
              fill={`url(#sticker-gojek-peel${suffix})`}
              mask={`url(#sticker-gojek-fold${suffix})`}
            />
          </g>
          <g className="sticker-flat-mobile">
            <image
              x="-7"
              y="-7"
              width="167"
              height="58"
              href="/studio-assets/gojek-sticker.png"
            />
            <image
              x="0"
              y="0"
              width="153"
              height="44"
              href="/studio-assets/gojek-sticker.svg"
            />
          </g>
        </svg>
      </span>
      <span className="experience-sticker experience-sticker--pinhome">
        <svg
          className="experience-sticker-art"
          role="img"
          aria-label="Pinhome"
          xmlns="http://www.w3.org/2000/svg"
          viewBox="-7 -7 181 40"
          style={{ width: "108.383%", margin: "-4.192%" }}
        >
          <image
            x="-7"
            y="-7"
            width="181"
            height="40"
            href="/studio-assets/pinhome-sticker.png"
          />
          <image
            x="0"
            y="0"
            width="167"
            height="26"
            href="/studio-assets/pinhome-sticker.svg"
          />
        </svg>
      </span>
      <span className="experience-sticker experience-sticker--nanovest">
        <svg
          className="experience-sticker-art"
          role="img"
          aria-label="Nanovest"
          xmlns="http://www.w3.org/2000/svg"
          viewBox="-7 -7 217 51"
          style={{ width: "106.897%", margin: "-3.448%" }}
        >
          <defs>
            <clipPath id={`sticker-nanovest-body${suffix}`}>
              <polygon points="-100,-100 500,-100 500,500 38,500 38,28 -100,166" />
            </clipPath>
            <clipPath id={`sticker-nanovest-cap${suffix}`}>
              <polygon points="38,28 38,500 -434,500" />
            </clipPath>
            <mask
              id={`sticker-nanovest-fold${suffix}`}
              style={{ maskType: "alpha" }}
              maskUnits="userSpaceOnUse"
              x="-40"
              y="-40"
              width="283"
              height="117"
            >
              <g transform="matrix(0 -1 -1 0 66 66)">
                <g clipPath={`url(#sticker-nanovest-cap${suffix})`}>
                  <image
                    x="-7"
                    y="-7"
                    width="217"
                    height="51"
                    href="/studio-assets/nanovest-sticker.png"
                  />
                </g>
              </g>
            </mask>
            <linearGradient
              id={`sticker-nanovest-peel${suffix}`}
              gradientUnits="userSpaceOnUse"
              x1="33"
              y1="33"
              x2="25"
              y2="25"
            >
              <stop offset="0" stopColor="#bfc4bc" />
              <stop offset=".36" stopColor="#e4e6df" />
              <stop offset=".70" stopColor="#fffcf4" />
              <stop offset="1" stopColor="#f5f4ef" />
            </linearGradient>
            <filter
              id={`sticker-nanovest-shadow${suffix}`}
              x="-30%"
              y="-40%"
              width="160%"
              height="180%"
              colorInterpolationFilters="sRGB"
            >
              <feDropShadow
                dx="0.9"
                dy="1.5"
                stdDeviation="1.05"
                floodColor="#1c2822"
                floodOpacity=".34"
              />
            </filter>
          </defs>
          <g
            className="sticker-folded-body"
            clipPath={`url(#sticker-nanovest-body${suffix})`}
          >
            <image
              x="-7"
              y="-7"
              width="217"
              height="51"
              href="/studio-assets/nanovest-sticker.png"
            />
            <image
              x="0"
              y="0"
              width="203"
              height="37"
              href="/studio-assets/nanovest-sticker.svg"
            />
          </g>
          <g
            className="sticker-folded-flap"
            filter={`url(#sticker-nanovest-shadow${suffix})`}
          >
            <rect
              x="-10"
              y="-10"
              width="223"
              height="57"
              fill={`url(#sticker-nanovest-peel${suffix})`}
              mask={`url(#sticker-nanovest-fold${suffix})`}
            />
          </g>
          <g className="sticker-flat-mobile">
            <image
              x="-7"
              y="-7"
              width="217"
              height="51"
              href="/studio-assets/nanovest-sticker.png"
            />
            <image
              x="0"
              y="0"
              width="203"
              height="37"
              href="/studio-assets/nanovest-sticker.svg"
            />
          </g>
        </svg>
      </span>
      <span className="experience-sticker experience-sticker--finpr">
        <svg
          className="experience-sticker-art"
          role="img"
          aria-label="FinPR"
          xmlns="http://www.w3.org/2000/svg"
          viewBox="-7 -7 165 51"
          style={{ width: "109.272%", margin: "-4.636%" }}
        >
          <image
            x="-7"
            y="-7"
            width="165"
            height="51"
            href="/studio-assets/finpr-sticker.png"
          />
          <image
            x="0"
            y="0"
            width="151"
            height="37"
            href="/studio-assets/finpr-sticker.svg"
          />
        </svg>
      </span>
      <span className="experience-sticker experience-sticker--inft">
        <svg
          className="experience-sticker-art"
          role="img"
          aria-label="INFT"
          xmlns="http://www.w3.org/2000/svg"
          viewBox="-7 -7 90 51"
          style={{ width: "118.421%", margin: "-9.211%" }}
        >
          <defs>
            <clipPath id={`sticker-inft-body${suffix}`}>
              <polygon points="-100,-69 500,-69 500,500 469,500" />
            </clipPath>
            <clipPath id={`sticker-inft-cap${suffix}`}>
              <polygon points="-100,-69 -100,500 469,500" />
            </clipPath>
            <mask
              id={`sticker-inft-fold${suffix}`}
              style={{ maskType: "alpha" }}
              maskUnits="userSpaceOnUse"
              x="-40"
              y="-40"
              width="156"
              height="117"
            >
              <g transform="matrix(0 1 1 0 -31 31)">
                <g clipPath={`url(#sticker-inft-cap${suffix})`}>
                  <image
                    x="-7"
                    y="-7"
                    width="90"
                    height="51"
                    href="/studio-assets/inft-sticker.png"
                  />
                </g>
              </g>
            </mask>
            <linearGradient
              id={`sticker-inft-peel${suffix}`}
              gradientUnits="userSpaceOnUse"
              x1="2"
              y1="33"
              x2="8"
              y2="27"
            >
              <stop offset="0" stopColor="#bfc4bc" />
              <stop offset=".36" stopColor="#e4e6df" />
              <stop offset=".70" stopColor="#fffcf4" />
              <stop offset="1" stopColor="#f5f4ef" />
            </linearGradient>
            <filter
              id={`sticker-inft-shadow${suffix}`}
              x="-30%"
              y="-40%"
              width="160%"
              height="180%"
              colorInterpolationFilters="sRGB"
            >
              <feDropShadow
                dx="0.9"
                dy="1.5"
                stdDeviation="1.05"
                floodColor="#1c2822"
                floodOpacity=".34"
              />
            </filter>
          </defs>
          <g
            className="sticker-folded-body"
            clipPath={`url(#sticker-inft-body${suffix})`}
          >
            <image
              x="-7"
              y="-7"
              width="90"
              height="51"
              href="/studio-assets/inft-sticker.png"
            />
            <image
              x="0"
              y="0"
              width="76"
              height="37"
              href="/studio-assets/inft-sticker.svg"
            />
          </g>
          <g
            className="sticker-folded-flap"
            filter={`url(#sticker-inft-shadow${suffix})`}
          >
            <rect
              x="-10"
              y="-10"
              width="96"
              height="57"
              fill={`url(#sticker-inft-peel${suffix})`}
              mask={`url(#sticker-inft-fold${suffix})`}
            />
          </g>
          <g className="sticker-flat-mobile">
            <image
              x="-7"
              y="-7"
              width="90"
              height="51"
              href="/studio-assets/inft-sticker.png"
            />
            <image
              x="0"
              y="0"
              width="76"
              height="37"
              href="/studio-assets/inft-sticker.svg"
            />
          </g>
        </svg>
      </span>
    </div>
  );
}
