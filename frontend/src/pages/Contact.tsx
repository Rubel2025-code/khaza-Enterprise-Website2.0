
import HeroContact from "../components/HeroContact";
import MapAirportTransfer from "../components/MapAirportTransfer";
import ContactForm from "../components/ContactForm";

export default function Contact() {
  return (
    <div className="w-full">
      <HeroContact />

      <section className="w-full bg-transparent">
        <div className="max-w-7xl mx-auto px-5 sm:px-6 py-12 md:py-16">

          {/* Section heading */}
          <div className="mb-10">
            <div className="flex items-center gap-3 mb-4">
              <span className="h-[2px] w-10 bg-[#96101A]" />
              <span className="text-xs font-bold uppercase tracking-[0.22em] text-[#96101A]">
                Visit Khaza Enterprise
              </span>
            </div>

            <h2 className="text-2xl md:text-3xl lg:text-4xl font-bold text-[#252525] leading-tight">
              WE ARE 20–30 MINUTES AWAY FROM
              <span className="block text-[#96101A] mt-1">
                SHAHEED MINAR, DHAKA UNIVERSITY
              </span>
            </h2>

            <p className="mt-4 text-sm md:text-base text-gray-500 max-w-2xl leading-7">
              Visit our location or send us a message. Our team is ready to
              assist you with your vehicle rental requirements.
            </p>
          </div>

          {/* Equal 50/50 layout */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 lg:gap-12 items-start">

            {/* Left: Map */}
            <div className="w-full min-w-0">
              <div className="mb-4">
                <h3 className="text-lg font-bold text-[#252525]">
                  Find Our Location
                </h3>
                <p className="text-sm text-gray-500 mt-1">
                  Find us easily using the map below.
                </p>
              </div>

              <div className="w-full overflow-hidden rounded-xl border border-gray-200 shadow-sm">
                <MapAirportTransfer />
              </div>
            </div>

            {/* Right: Transparent contact form */}
            <div className="w-full min-w-0">
              <ContactForm />
            </div>

          </div>
        </div>
      </section>
    </div>
  );
}
