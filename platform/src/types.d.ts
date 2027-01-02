declare module "zipcodes" {
  type Zip = { zip: string; latitude: number; longitude: number; city: string; state: string; country: string };
  const api: {
    lookup(zip: string): Zip | undefined;
    lookupByName(city: string, state: string): Zip[];
  };
  export default api;
}
