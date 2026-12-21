import React from "react";
import { useLocation, useNavigate } from "react-router-dom";
import type { Car } from "../types/car.types";

const COLORS = {
  red: "#FF2428",
  burgundy: "#96101A",
  charcoal: "#45444A",
  black: "#080808",
  white: "#FFFFFF",
  muted: "#D0C5C7",
  border: "rgba(255,255,255,0.13)",
};

const iconStyle: React.CSSProperties = {
  width: 17,
  height: 17,
  flexShrink: 0,
  color: COLORS.red,
};

const FuelIcon = () => (
  <svg style={iconStyle} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 22V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v17" />
    <path d="M3 10h12M7 6h4" />
    <path d="M15 7h2l3 3v8a2 2 0 0 0 4 0v-7l-3-3" />
  </svg>
);

const DoorIcon = () => (
  <svg style={iconStyle} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="2" width="18" height="20" rx="2" />
    <circle cx="15" cy="12" r="1" fill="currentColor" />
  </svg>
);

const PeopleIcon = () => (
  <svg style={iconStyle} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
    <circle cx="9" cy="7" r="4" />
    <path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
  </svg>
);

const GearIcon = () => (
  <svg style={iconStyle} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06-1.7 2.94-.09-.03a1.7 1.7 0 0 0-1.83.34l-.07.06h-3.4l-.03-.09a1.7 1.7 0 0 0-1.4-1.2l-.09-.01-2.94-1.7.03-.09a1.7 1.7 0 0 0-.34-1.83l-.06-.07v-3.4l.09-.03a1.7 1.7 0 0 0 1.2-1.4l.01-.09 1.7-2.94.09.03a1.7 1.7 0 0 0 1.83-.34l.07-.06h3.4l.03.09a1.7 1.7 0 0 0 1.4 1.2l.09.01 2.94 1.7-.03.09a1.7 1.7 0 0 0 .34 1.83l.06.07v3.4z" transform="translate(-2 -2) scale(1.16)" />
    <path d="M12 2v2M12 20v2M2 12h2M20 12h2" />
  </svg>
);

const CarIcon = () => (
  <svg
    width="25"
    height="19"
    viewBox="0 0 32 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M5 15L7.5 8.5C8 7.2 9 6.5 10.5 6.5H22C23.5 6.5 24.5 7.2 25 8.5L27 15" />
    <path d="M3 15H29V19H3V15Z" />
    <path d="M7 15L9 11H23L25 15" />
    <circle cx="9" cy="19" r="2.5" fill="#080808" />
    <circle cx="23" cy="19" r="2.5" fill="#080808" />
  </svg>
);

const styles: Record<string, React.CSSProperties> = {
  card: {
    width: "100%",
    minWidth: 0,
    height: "100%",
    background: COLORS.black,
    borderRadius: 26,
    overflow: "hidden",
    cursor: "pointer",
    display: "flex",
    flexDirection: "column",
    border: "1px solid rgba(0,0,0,0.06)",
    transition:
      "transform 350ms cubic-bezier(0.22,1,0.36,1), box-shadow 350ms ease",
    boxShadow: "0 12px 30px rgba(0,0,0,0.10)",
  },

  imageWrap: {
    position: "relative",
    height: "clamp(175px, 22vw, 245px)",
    overflow: "hidden",
    background: "#EDEDED",
    flexShrink: 0,
  },

  image: {
    display: "block",
    width: "100%",
    height: "100%",
    objectFit: "cover",
    objectPosition: "center",
    transition: "transform 550ms cubic-bezier(0.22,1,0.36,1)",
  },

  categoryBadge: {
    position: "absolute",
    top: 16,
    left: 16,
    padding: "9px 14px",
    borderRadius: 10,
    background: "rgba(150,16,26,0.92)",
    color: COLORS.white,
    fontSize: 11,
    fontWeight: 800,
    letterSpacing: "1.5px",
    textTransform: "uppercase",
    backdropFilter: "blur(8px)",
  },

  unavailableBadge: {
    position: "absolute",
    bottom: 16,
    left: 16,
    padding: "7px 12px",
    borderRadius: 10,
    background: "rgba(8,8,8,0.82)",
    color: COLORS.white,
    fontSize: 11,
    fontWeight: 800,
    letterSpacing: "1px",
    textTransform: "uppercase",
  },

  details: {
    padding: "clamp(16px, 2.5vw, 22px) clamp(14px, 2.5vw, 22px) 24px",
    background: "linear-gradient(145deg, #96101A 0%, #080808 145%)",
    color: COLORS.white,
    display: "flex",
    flexDirection: "column",
    gap: 0,
    flex: 1,
    minWidth: 0,
    boxSizing: "border-box",
  },

  group: {
    margin: 0,
    color: "#E4D8DA",
    fontSize: 11,
    fontWeight: 700,
    letterSpacing: "2px",
    textTransform: "uppercase",
  },

  accentLine: {
    width: 42,
    height: 3,
    borderRadius: 4,
    background: COLORS.red,
    marginTop: 9,
    marginBottom: 12,
  },

  title: {
    margin: 0,
    fontSize: "clamp(20px, 2vw, 28px)",
    lineHeight: 1.15,
    fontWeight: 900,
    letterSpacing: "-0.5px",
    overflowWrap: "anywhere",
    minWidth: 0,
  },

  brand: {
    color: COLORS.white,
  },

  model: {
    color: COLORS.red,
  },

  similar: {
    margin: "7px 0 0",
    fontSize: 12,
    color: COLORS.muted,
  },

  divider: {
    height: 1,
    background: COLORS.border,
    margin: "20px 0",
    flexShrink: 0,
  },

  specs: {
    display: "grid",
    gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
    columnGap: 8,
    rowGap: 16,
    minWidth: 0,
  },

  spec: {
    minWidth: 0,
    display: "flex",
    alignItems: "center",
    gap: 6,
    color: "#F4F4F4",
    fontSize: 12,
    fontWeight: 500,
    lineHeight: 1.4,
  },

  specLabel: {
    minWidth: 0,
    overflowWrap: "anywhere",
  },

  transmission: {
    display: "flex",
    alignItems: "center",
    gap: 9,
    marginTop: 21,
    color: "#F4F4F4",
    fontSize: 12,
    fontWeight: 500,
  },

  bookButton: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    alignSelf: "flex-end",
    marginTop: "auto",
    minWidth: 184,
    minHeight: 48,
    boxSizing: "border-box",
    padding: "13px 22px",
    border: "1px solid rgba(255,255,255,0.35)",
    borderRadius: 12,
    background: "linear-gradient(135deg, #FF2428 0%, #96101A 100%)",
    color: COLORS.white,
    fontSize: 12,
    fontWeight: 900,
    letterSpacing: "1.4px",
    cursor: "pointer",
    boxShadow: "0 7px 18px rgba(8,8,8,0.24)",
    transition:
      "transform 280ms cubic-bezier(0.22,1,0.36,1), box-shadow 280ms ease, filter 280ms ease",
  },
};

interface CarCardProps {
  car: Car;
  onClick: (car: Car) => void;
}

const CarCard: React.FC<CarCardProps> = ({ car, onClick }) => {
  const [hovered, setHovered] = React.useState(false);
  const [bookHovered, setBookHovered] = React.useState(false);
  const [isBooking, setIsBooking] = React.useState(false);

  const navigate = useNavigate();
  const location = useLocation();

  const handleBookNow = (
    event: React.MouseEvent<HTMLButtonElement>
  ) => {
    event.stopPropagation();

    if (isBooking) return;

    setIsBooking(true);
  };

  const handleCarAnimationEnd = (
  event: React.AnimationEvent<HTMLSpanElement>
) => {
  if (event.animationName !== "khazaCarDrive" || !isBooking) return;

  const slug = car.slug;

  if (!slug) {
    setIsBooking(false);
    return;
  }

  navigate(`/book/${encodeURIComponent(slug)}${location.search}`);
};

  return (
    <>
      <style>
        {`
          @keyframes khazaCarJump {
            0%, 100% {
              transform: translateY(0);
            }
            35% {
              transform: translateY(-5px) rotate(-5deg);
            }
            65% {
              transform: translateY(1px) rotate(3deg);
            }
          }

          @keyframes khazaCarDrive {
            0% {
              transform: translateX(0) scale(1);
              opacity: 1;
            }
            35% {
              transform: translateX(12px) translateY(-3px) scale(1.08);
            }
            100% {
              transform: translateX(95px) scale(0.75);
              opacity: 0;
            }
          }

          @media (prefers-reduced-motion: reduce) {
            .khaza-book-car {
              animation-duration: 1ms !important;
              animation-iteration-count: 1 !important;
            }
          }
        `}
      </style>

      <article
        style={{
          ...styles.card,
          transform: hovered ? "translateY(-5px)" : "translateY(0)",
          boxShadow: hovered
            ? "0 24px 48px rgba(0,0,0,0.20)"
            : "0 12px 30px rgba(0,0,0,0.10)",
        }}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => {
          setHovered(false);
          setBookHovered(false);
        }}
        onClick={() => onClick(car)}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return;

          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            onClick(car);
          }
        }}
        role="button"
        tabIndex={0}
        aria-label={`View details for ${car.brand} ${car.model}`}
      >
        <div style={styles.imageWrap}>
          <img
            src={car.images?.[0]}
            alt={`${car.brand} ${car.model}`}
            loading="lazy"
            style={{
              ...styles.image,
              transform: hovered ? "scale(1.045)" : "scale(1)",
            }}
          />

          <span style={styles.categoryBadge}>{car.category}</span>

          {car.available === false && (
            <span style={styles.unavailableBadge}>
              Currently unavailable
            </span>
          )}
        </div>

        <div style={styles.details}>
          <p style={styles.group}>{car.group || car.category}</p>

          <div style={styles.accentLine} />

          <h3 style={styles.title}>
            <span style={styles.brand}>{car.brand} </span>
            <span style={styles.model}>{car.model}</span>
          </h3>

          <p style={styles.similar}>Or similar vehicle</p>

          <div style={styles.divider} />

          <div style={styles.specs}>
            <div style={styles.spec}>
              <FuelIcon />
              <span style={styles.specLabel}>{car.fuel}</span>
            </div>

            {car.doors > 0 && (
              <div style={styles.spec}>
                <DoorIcon />
                <span style={styles.specLabel}>{car.doors} Doors</span>
              </div>
            )}

            <div style={styles.spec}>
              <PeopleIcon />
              <span style={styles.specLabel}>{car.people} People</span>
            </div>
          </div>

          <div style={styles.transmission}>
            <GearIcon />
            <span>{car.transmission}</span>
          </div>

          <button
            type="button"
            disabled={isBooking}
            style={{
              ...styles.bookButton,
              overflow: "hidden",
              opacity: isBooking ? 0.95 : 1,
              cursor: isBooking ? "default" : "pointer",
              transform:
                bookHovered && !isBooking
                  ? "translateY(-3px) scale(1.02)"
                  : "translateY(0) scale(1)",
              boxShadow: bookHovered
                ? "0 12px 26px rgba(255,36,40,0.30)"
                : "0 7px 18px rgba(8,8,8,0.24)",
              filter: bookHovered ? "brightness(1.12)" : "brightness(1)",
            }}
            onClick={handleBookNow}
            onMouseEnter={() => setBookHovered(true)}
            onMouseLeave={() => setBookHovered(false)}
            aria-label={`Book ${car.brand} ${car.model}`}
          >
            <span>{isBooking ? "BOOKING..." : "BOOK NOW"}</span>

            <span
              className="khaza-book-car"
              onAnimationEnd={handleCarAnimationEnd}
              style={{
                display: "inline-flex",
                alignItems: "center",
                flexShrink: 0,
                animation: isBooking
                  ? "khazaCarDrive 650ms cubic-bezier(0.22,1,0.36,1) forwards"
                  : bookHovered
                    ? "khazaCarJump 550ms ease-in-out infinite"
                    : "none",
              }}
            >
              <CarIcon />
            </span>
          </button>
        </div>
      </article>
    </>
  );
};

export default CarCard;