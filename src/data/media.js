// Replacement images, editable through the content system (document
// "media/app"). An empty value means "use the image built into the app".
export const MEDIA = {
    slots: {
        homeRecommender: '',
        homeOfficers: '',
        leadershipSupport: '',
    },
    // Officer photos, keyed by the officer's image name.
    officers: {},
    // Competition pictures, keyed by event id.
    events: {},
};

export const slotImage = (name, bundled) => MEDIA.slots[name] || bundled;
