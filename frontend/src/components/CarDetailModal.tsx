
import React, { useState, useEffect, useCallback } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { bookingSearchParams } from "../utils/booking";
import type { Car } from "../types/car.types";
import {
  COLORS,
  FONTS,
  FONT_WEIGHTS,
  BORDER_RADIUS,
  TRANSITIONS,
  SHADOWS,
} from "../constants/Styleconstants";

// Icons

const CloseIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
    <line x1="18" y1="6" x2="6" y2="18" />
    <line x1="6" y1="6" x2="18" y2="18" />
  </svg>
);

const ChevronLeft = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="15 18 9 12 15 6" />
  </svg>
);

const ChevronRight = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="9 18 15 12 9 6" />
  </svg>
);

const CheckIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="20 6 9 17 4 12" />
  </svg>
);

const FuelIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 22V6a2 2 0 012-2h8a2 2 0 012 2v16" />
    <path d="M3 11h12" />
    <path d="M15 6h2a2 2 0 012 2v3a2 2 0 002 2v5a2 2 0 01-4 0v-5a2 2 0 000-4V7" />
  </svg>
);

const PeopleIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" />
    <circle cx="9" cy="7" r="4" />
    <path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75" />
  </svg>
);

const DoorIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="2" width="18" height="20" rx="2" />
    <circle cx="15" cy="12" r="1" fill="currentColor" />
  </svg>
);

const GearIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="3" />
    <path d="M19.07 4.93l-1.41 1.41M4.93 4.93l1.41 1.41M4.93 19.07l1.41-1.41M19.07 19.07l-1.41-1.41M12 2v2M12 20v2M2 12h2M20 12h2" />
  </svg>
);

// Types

interface CarDetailModalProps {
  car: Car | null;
  onClose: () => void;
  detailsStatus?: "loading" | "error" | "ready";
}

// Component

const CarDetailModal: React.FC<CarDetailModalProps> = ({
  car,
  onClose,
  detailsStatus = "ready",
}) => {
  const navigate = useNavigate();
  const { search } = useLocation();

  const [activeImg, setActiveImg] = useState(0);
  const [touchStartX, setTouchStartX] = useState<number | null>(null);
  const [slideDir, setSlideDir] = useState<"left" | "right" | null>(null);
  const [animating, setAnimating] = useState(false);

  useEffect(() => {
    setActiveImg(0);
  }, [car]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };

    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onClose]);

  useEffect(() => {
    if (car) document.body.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = "";
    };
  }, [car]);

  const goTo = useCallback(
    (dir: "left" | "right") => {
      if (!car || animating || car.images.length <= 1) return;

      setSlideDir(dir);
      setAnimating(true);

      setTimeout(() => {
        setActiveImg((prev) =>
          dir === "right"
            ? (prev + 1) % car.images.length
            : (prev - 1 + car.images.length) % car.images.length
        );

        setSlideDir(null);
        setAnimating(false);
      }, 250);
    },
    [car, animating]
  );

  const handleTouchStart = (e: React.TouchEvent) => {
    setTouchStartX(e.touches[0].clientX);
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX === null) return;

    const diff = touchStartX - e.changedTouches[0].clientX;

    if (Math.abs(diff) > 40) {
      goTo(diff > 0 ? "right" : "left");
    }

    setTouchStartX(null);
  };

  if (!car) return null;

  return (
    <>
      {/* Responsive modal styles */}
      <style>{`
        @keyframes fadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }

        @keyframes slideUp {
          from {
            opacity: 0;
            transform: translateY(30px) scale(0.97);
          }
          to {
            opacity: 1;
            transform: translateY(0) scale(1);
          }
        }

        @keyframes slideInFade {
          from {
            opacity: 0;
            transform: scale(1.03);
          }
          to {
            opacity: 1;
            transform: scale(1);
          }
        }

        @keyframes slideOutLeft {
          from {
            opacity: 1;
            transform: translateX(0);
          }
          to {
            opacity: 0;
            transform: translateX(-40px);
          }
        }

        @keyframes slideOutRight {
          from {
            opacity: 1;
            transform: translateX(0);
          }
          to {
            opacity: 0;
            transform: translateX(40px);
          }
        }

        .khaza-modal-layout {
          display: flex;
          flex-direction: row;
          width: 100%;
          max-width: 1050px;
          height: min(82vh, 720px);
          max-height: 90vh;
          overflow: hidden;
        }

        .khaza-modal-image {
          position: relative;
          flex: 0 0 45%;
          min-width: 0;
          min-height: 0;
          overflow: hidden;
          background: ${COLORS.dark};
        }

        .khaza-modal-details {
          flex: 1;
          min-width: 0;
          min-height: 0;
          overflow-y: auto;
          padding: 28px;
          overscroll-behavior: contain;
          scrollbar-width: thin;
          scrollbar-color: #B8B8B8 transparent;
        }

        .khaza-modal-stats {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 10px;
          margin-bottom: 22px;
        }

        .khaza-modal-title {
          font-size: 32px;
        }

        .khaza-modal-thumbnails {
          position: absolute;
          top: 16px;
          left: 16px;
          right: 58px;
          display: flex;
          gap: 7px;
          overflow-x: auto;
          scrollbar-width: none;
          z-index: 3;
        }

        .khaza-modal-thumbnails::-webkit-scrollbar {
          display: none;
        }

        .khaza-modal-cta {
          display: flex;
          align-items: center;
          justify-content: flex-end;
          flex-wrap: wrap;
          gap: 10px;
          border-top: 1px solid ${COLORS.borderGray};
          padding-top: 20px;
          margin-top: 20px;
        }

        @media (max-width: 760px) {
          .khaza-modal-layout {
            flex-direction: column;
            width: 100%;
            height: auto;
            max-height: 90vh;
          }

          .khaza-modal-image {
            flex: 0 0 auto;
            width: 100%;
            height: clamp(190px, 29vh, 260px);
          }

          .khaza-modal-details {
            flex: 1 1 auto;
            padding: 18px;
            overflow-y: auto;
          }

          .khaza-modal-title {
            font-size: 25px;
          }

          .khaza-modal-stats {
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 8px;
            margin-bottom: 18px;
          }

          .khaza-modal-cta {
            position: sticky;
            bottom: -18px;
            background: ${COLORS.white};
            padding: 14px 0 18px;
            margin-top: 16px;
          }
        }

        @media (max-width: 380px) {
          .khaza-modal-details {
            padding: 14px;
          }

          .khaza-modal-title {
            font-size: 22px;
          }

          .khaza-modal-cta button {
            padding-left: 16px !important;
            padding-right: 16px !important;
          }
        }

        @media (max-height: 600px) and (min-width: 761px) {
          .khaza-modal-layout {
            height: 88vh;
          }
        }
      `}</style>

      {/* Backdrop */}
      <div
        onClick={onClose}
        style={{
          position: "fixed",
          inset: 0,
          zIndex: 200,
          background: "rgba(0,0,0,0.72)",
          backdropFilter: "blur(6px)",
          animation: "fadeIn 0.2s ease",
        }}
      />

      {/* Modal container */}
      <div
        style={{
          position: "fixed",
          inset: 0,
          zIndex: 201,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: 16,
          pointerEvents: "none",
        }}
      >
        <div
          className="khaza-modal-layout"
          style={{
            background: COLORS.white,
            borderRadius: BORDER_RADIUS.round,
            pointerEvents: "auto",
            animation: "slideUp 0.3s cubic-bezier(0.34,1.56,0.64,1)",
            boxShadow: SHADOWS.modal,
          }}
        >
          {/* Image section */}
          <div
            className="khaza-modal-image"
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
          >
            <img
              key={activeImg}
              src={car.images[activeImg]}
              alt={`${car.brand} ${car.model} - view ${activeImg + 1}`}
              style={{
                width: "100%",
                height: "100%",
                objectFit: "contain",
                background: COLORS.dark,
                display: "block",
                animation: animating
                  ? slideDir === "right"
                    ? "slideOutLeft 0.25s ease forwards"
                    : "slideOutRight 0.25s ease forwards"
                  : "slideInFade 0.3s ease",
              }}
            />

            <div
              style={{
                position: "absolute",
                inset: 0,
                background: `linear-gradient(to bottom, transparent 45%, ${COLORS.black70} 100%)`,
                pointerEvents: "none",
              }}
            />

            {/* Vehicle title */}
            <div
              style={{
                position: "absolute",
                bottom: 24,
                left: 22,
                right: 18,
                zIndex: 2,
              }}
            >
              <p
                style={{
                  color: COLORS.white65,
                  fontSize: 11,
                  fontWeight: FONT_WEIGHTS.semibold,
                  letterSpacing: "2px",
                  textTransform: "uppercase",
                  fontFamily: FONTS.condensed,
                  margin: 0,
                }}
              >
                {car.group}
              </p>

              <h2
                className="khaza-modal-title"
                style={{
                  fontFamily: FONTS.condensed,
                  fontWeight: FONT_WEIGHTS.black,
                  color: COLORS.white,
                  lineHeight: 1.05,
                  margin: "5px 0 0",
                }}
              >
                {car.brand}{" "}
                <span style={{ color: COLORS.accent }}>{car.model}</span>
              </h2>

              <p
                style={{
                  color: COLORS.white55,
                  fontSize: 12,
                  margin: "5px 0 0",
                }}
              >
                or similar
              </p>
            </div>

            {/* Previous / Next buttons */}
            {car.images.length > 1 && (
              <>
                <button
                  onClick={() => goTo("left")}
                  style={navBtnStyle("left")}
                  aria-label="Previous image"
                >
                  <ChevronLeft />
                </button>

                <button
                  onClick={() => goTo("right")}
                  style={navBtnStyle("right")}
                  aria-label="Next image"
                >
                  <ChevronRight />
                </button>
              </>
            )}

            {/* Image progress indicator */}
            {car.images.length > 1 && (
              <div
                style={{
                  position: "absolute",
                  bottom: 0,
                  left: 0,
                  right: 0,
                  height: 3,
                  background: COLORS.black55,
                  display: "flex",
                  zIndex: 3,
                }}
              >
                {car.images.map((_, i) => (
                  <div
                    key={i}
                    style={{
                      flex: 1,
                      background:
                        i === activeImg ? COLORS.white : "transparent",
                      transition: `background ${TRANSITIONS.fast}`,
                    }}
                  />
                ))}
              </div>
            )}

            {/* Thumbnails */}
            {car.images.length > 1 && (
              <div className="khaza-modal-thumbnails">
                {car.images.map((img, i) => (
                  <button
                    key={i}
                    onClick={() => setActiveImg(i)}
                    aria-label={`View image ${i + 1}`}
                    style={{
                      width: 46,
                      height: 34,
                      borderRadius: BORDER_RADIUS.sm,
                      overflow: "hidden",
                      border:
                        i === activeImg
                          ? `2px solid ${COLORS.accent}`
                          : `2px solid ${COLORS.white50}`,
                      cursor: "pointer",
                      padding: 0,
                      flexShrink: 0,
                      background: COLORS.dark,
                    }}
                  >
                    <img
                      src={img}
                      alt=""
                      style={{
                        width: "100%",
                        height: "100%",
                        objectFit: "cover",
                        display: "block",
                      }}
                    />
                  </button>
                ))}
              </div>
            )}

            {/* Close button */}
            <button
              onClick={onClose}
              style={{
                position: "absolute",
                top: 14,
                right: 14,
                background: COLORS.black55,
                backdropFilter: "blur(4px)",
                border: "none",
                color: COLORS.white,
                cursor: "pointer",
                width: 36,
                height: 36,
                borderRadius: BORDER_RADIUS.circle,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                zIndex: 4,
                transition: `background ${TRANSITIONS.fast}`,
              }}
              aria-label="Close"
            >
              <CloseIcon />
            </button>
          </div>

          {/* Details section */}
          <div className="khaza-modal-details">
            {/* Vehicle specifications */}
            <div className="khaza-modal-stats">
              {[
                { icon: <FuelIcon />, label: "Fuel", value: car.fuel },
                ...(car.doors > 0
                  ? [
                      {
                        icon: <DoorIcon />,
                        label: "Doors",
                        value: `${car.doors} Doors`,
                      },
                    ]
                  : []),
                {
                  icon: <PeopleIcon />,
                  label: "Seats",
                  value: `${car.people} People`,
                },
                {
                  icon: <GearIcon />,
                  label: "Gearbox",
                  value: car.transmission,
                },
              ].map((stat) => (
                <div
                  key={stat.label}
                  style={{
                    background: COLORS.lightGray,
                    borderRadius: BORDER_RADIUS.xl,
                    padding: "12px 13px",
                    display: "flex",
                    flexDirection: "column",
                    gap: 5,
                    minWidth: 0,
                  }}
                >
                  <div style={{ color: COLORS.primary }}>{stat.icon}</div>

                  <p
                    style={{
                      fontSize: 10,
                      color: COLORS.inputGray,
                      fontWeight: FONT_WEIGHTS.semibold,
                      textTransform: "uppercase",
                      letterSpacing: "1px",
                      margin: 0,
                    }}
                  >
                    {stat.label}
                  </p>

                  <p
                    style={{
                      fontSize: 14,
                      fontWeight: FONT_WEIGHTS.bold,
                      color: COLORS.dark,
                      margin: 0,
                      overflowWrap: "anywhere",
                    }}
                  >
                    {stat.value}
                  </p>
                </div>
              ))}
            </div>

            {/* Description */}
            {detailsStatus === "loading" ? (
              <div
                role="status"
                aria-label="Loading details"
                style={{ marginBottom: 20 }}
              >
                <div
                  style={{
                    height: 13,
                    borderRadius: 7,
                    background: "#EDEDED",
                    marginBottom: 10,
                    width: "100%",
                  }}
                />
                <div
                  style={{
                    height: 13,
                    borderRadius: 7,
                    background: "#EDEDED",
                    marginBottom: 10,
                    width: "92%",
                  }}
                />
                <div
                  style={{
                    height: 13,
                    borderRadius: 7,
                    background: "#EDEDED",
                    width: "60%",
                  }}
                />
              </div>
            ) : detailsStatus === "error" ? (
              <p
                style={{
                  fontSize: 14,
                  fontStyle: "italic",
                  color: COLORS.darkGray,
                  marginBottom: 20,
                }}
              >
                The full description couldn't be loaded right now.
              </p>
            ) : (
              <p
                style={{
                  fontSize: 14,
                  lineHeight: 1.65,
                  color: COLORS.darkGray,
                  margin: "0 0 22px",
                }}
              >
                {car.description}
              </p>
            )}

            {/* Included features */}
            {car.features.length > 0 && (
              <>
                <h4
                  style={{
                    fontFamily: FONTS.condensed,
                    fontWeight: FONT_WEIGHTS.extrabold,
                    fontSize: 18,
                    color: COLORS.dark,
                    letterSpacing: "-0.2px",
                    margin: "0 0 12px",
                  }}
                >
                  Included Features
                </h4>

                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    gap: 8,
                    marginBottom: 12,
                  }}
                >
                  {car.features.map((f) => (
                    <span
                      key={f}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        background: "#FFF0F3",
                        border: "1px solid rgba(139,26,58,0.15)",
                        borderRadius: BORDER_RADIUS.md,
                        padding: "7px 11px",
                        fontSize: 12,
                        fontWeight: FONT_WEIGHTS.semibold,
                        color: COLORS.primary,
                      }}
                    >
                      <CheckIcon />
                      {f}
                    </span>
                  ))}
                </div>
              </>
            )}

            {/* Action buttons */}
            <div className="khaza-modal-cta">
              <button
                onClick={onClose}
                style={{
                  padding: "12px 22px",
                  borderRadius: BORDER_RADIUS.lg,
                  border: `2px solid ${COLORS.borderGray}`,
                  background: "transparent",
                  fontSize: 13,
                  fontWeight: FONT_WEIGHTS.bold,
                  color: COLORS.mediumGray,
                  cursor: "pointer",
                  fontFamily: FONTS.condensed,
                  letterSpacing: "0.5px",
                }}
              >
                BACK
              </button>

              <button
                disabled={car.available === false || !car.slug}
                onClick={() => {
                 if (!car.slug || car.available === false) return;

                 onClose();

                navigate(
                `/book/${encodeURIComponent(car.slug)}${bookingSearchParams(search)}`
                 );
             }}
                style={{
                  padding: "12px 25px",
                  borderRadius: BORDER_RADIUS.lg,
                  border: "none",
                  background: COLORS.primary,
                  fontSize: 13,
                  fontWeight: FONT_WEIGHTS.bold,
                  color: COLORS.white,
                  cursor:
                    car.available === false || !car.slug
                      ? "not-allowed"
                      : "pointer",
                  opacity: car.available === false || !car.slug ? 0.55 : 1,
                  fontFamily: FONTS.condensed,
                  letterSpacing: "1px",
                  transition: `background ${TRANSITIONS.fast}`,
                }}
                onMouseEnter={(e) => {
                  if (car.available !== false && car.slug) {
                    e.currentTarget.style.background = COLORS.primaryDark;
                  }
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = COLORS.primary;
                }}
              >
                {car.available === false ? "UNAVAILABLE" : "BOOK NOW"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
};

// Image navigation button style

const navBtnStyle = (side: "left" | "right"): React.CSSProperties => ({
  position: "absolute",
  top: "50%",
  [side]: 12,
  transform: "translateY(-50%)",
  background: COLORS.black50,
  backdropFilter: "blur(4px)",
  border: "none",
  color: COLORS.white,
  width: 38,
  height: 38,
  borderRadius: BORDER_RADIUS.circle,
  cursor: "pointer",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  transition: `background ${TRANSITIONS.fast}`,
  zIndex: 2,
});

export default CarDetailModal;
